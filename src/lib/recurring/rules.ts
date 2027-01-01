import { and, asc, eq, inArray, lt, lte, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  accounts,
  categories,
  payees,
  recurringRuleSplits,
  recurringRules,
  subscriptionMetadata,
  transactions,
  type RecurrenceFrequency,
  type RecurringKind,
  type RecurringStatus,
} from '@/db/schema';
import type { WorkspaceWithRole } from '@/lib/auth/current-user';
import { validateSplits } from '@/lib/ledger/balance';
import { createTransactionInTx, LedgerError, upsertPayee } from '@/lib/ledger/transactions';
import { todayIsoDate } from '@/lib/ledger/validation';
import { assertMinorUnits } from '@/lib/money';
import {
  normalizeSubscriptionCents,
  parseIsoDateParts,
  stepOccurrenceDate,
} from './engine';
import type { UpsertRecurringRuleInput } from './parse-rule-body';

export interface RecurringRuleSplitView {
  id: string;
  categoryId: string | null;
  categoryName: string | null;
  categoryPresetKey: string | null;
  amountCents: number;
  memo: string | null;
}

export interface SubscriptionMetadataView {
  providerUrl: string | null;
  reminderDaysBefore: number;
  autoRenew: boolean;
  cancelledAt: string | null;
  notes: string | null;
}

export interface RecurringRuleListItem {
  id: string;
  workspaceId: string;
  name: string;
  kind: RecurringKind;
  accountId: string;
  accountName: string;
  accountCurrency: string;
  transferAccountId: string | null;
  transferAccountName: string | null;
  amountCents: number;
  payeeId: string | null;
  payeeName: string | null;
  memo: string | null;
  frequency: RecurrenceFrequency;
  interval: number;
  startDate: string;
  nextDueDate: string;
  endDate: string | null;
  autoPost: boolean;
  status: RecurringStatus;
  splits: RecurringRuleSplitView[];
  subscription: SubscriptionMetadataView | null;
  normalizedMonthlyCents: number;
  normalizedYearlyCents: number;
}

export interface BookSubscriptionSummary {
  workspaceId: string;
  workspaceName: string;
  workspaceType: WorkspaceWithRole['type'];
  currency: string;
  activeCount: number;
  monthlyCents: number;
  yearlyCents: number;
}

export async function listRecurringRules(
  workspaceId: string,
  options?: { subscriptionsOnly?: boolean },
): Promise<RecurringRuleListItem[]> {
  const db = getDb();

  const [ruleRows, wsAccounts, wsCategories, wsPayees] = await Promise.all([
    db
      .select()
      .from(recurringRules)
      .where(eq(recurringRules.workspaceId, workspaceId))
      .orderBy(asc(recurringRules.nextDueDate), asc(recurringRules.name)),
    db.select().from(accounts).where(eq(accounts.workspaceId, workspaceId)),
    db.select().from(categories).where(eq(categories.workspaceId, workspaceId)),
    db.select().from(payees).where(eq(payees.workspaceId, workspaceId)),
  ]);

  if (ruleRows.length === 0) {
    return [];
  }

  const ruleIds = ruleRows.map((r) => r.id);
  const [splitRows, subRows] = await Promise.all([
    db
      .select()
      .from(recurringRuleSplits)
      .where(inArray(recurringRuleSplits.recurringRuleId, ruleIds))
      .orderBy(asc(recurringRuleSplits.sortOrder)),
    db
      .select()
      .from(subscriptionMetadata)
      .where(inArray(subscriptionMetadata.recurringRuleId, ruleIds)),
  ]);

  const accountMap = new Map(wsAccounts.map((a) => [a.id, a]));
  const categoryMap = new Map(wsCategories.map((c) => [c.id, c]));
  const payeeMap = new Map(wsPayees.map((p) => [p.id, p]));
  const subMap = new Map(subRows.map((s) => [s.recurringRuleId, s]));

  const splitsByRule = new Map<string, RecurringRuleSplitView[]>();
  for (const s of splitRows) {
    const cat = s.categoryId ? categoryMap.get(s.categoryId) : undefined;
    const list = splitsByRule.get(s.recurringRuleId) ?? [];
    list.push({
      id: s.id,
      categoryId: s.categoryId,
      categoryName: cat?.name ?? null,
      categoryPresetKey: cat?.presetKey ?? null,
      amountCents: s.amountCents,
      memo: s.memo,
    });
    splitsByRule.set(s.recurringRuleId, list);
  }

  const items: RecurringRuleListItem[] = [];
  for (const rule of ruleRows) {
    const sub = subMap.get(rule.id);
    if (options?.subscriptionsOnly && !sub) {
      continue;
    }
    const acc = accountMap.get(rule.accountId);
    if (!acc) continue;
    const transferAcc = rule.transferAccountId
      ? accountMap.get(rule.transferAccountId)
      : undefined;
    const payee = rule.payeeId ? payeeMap.get(rule.payeeId) : undefined;
    const norm = normalizeSubscriptionCents(rule.amountCents, rule.frequency, rule.interval);

    items.push({
      id: rule.id,
      workspaceId: rule.workspaceId,
      name: rule.name,
      kind: rule.kind,
      accountId: rule.accountId,
      accountName: acc.name,
      accountCurrency: acc.currency,
      transferAccountId: rule.transferAccountId,
      transferAccountName: transferAcc?.name ?? null,
      amountCents: rule.amountCents,
      payeeId: rule.payeeId,
      payeeName: payee?.name ?? null,
      memo: rule.memo,
      frequency: rule.frequency,
      interval: rule.interval,
      startDate: rule.startDate,
      nextDueDate: rule.nextDueDate,
      endDate: rule.endDate,
      autoPost: rule.autoPost,
      status: rule.status,
      splits: splitsByRule.get(rule.id) ?? [],
      subscription: sub
        ? {
            providerUrl: sub.providerUrl,
            reminderDaysBefore: sub.reminderDaysBefore,
            autoRenew: sub.autoRenew,
            cancelledAt: sub.cancelledAt,
            notes: sub.notes,
          }
        : null,
      normalizedMonthlyCents: norm.monthlyCents,
      normalizedYearlyCents: norm.yearlyCents,
    });
  }

  return items;
}

export async function listCrossBookSubscriptionSummaries(
  userWorkspaces: ReadonlyArray<WorkspaceWithRole>,
): Promise<BookSubscriptionSummary[]> {
  if (userWorkspaces.length === 0) return [];
  const db = getDb();
  const wsIds = userWorkspaces.map((w) => w.id);

  const rows = await db
    .select({
      workspaceId: recurringRules.workspaceId,
      kind: recurringRules.kind,
      status: recurringRules.status,
      amountCents: recurringRules.amountCents,
      frequency: recurringRules.frequency,
      interval: recurringRules.interval,
    })
    .from(recurringRules)
    .innerJoin(subscriptionMetadata, eq(subscriptionMetadata.recurringRuleId, recurringRules.id))
    .where(and(inArray(recurringRules.workspaceId, wsIds), eq(recurringRules.status, 'active')));

  const totalsByWs = new Map<
    string,
    { activeCount: number; monthlyCents: number; yearlyCents: number }
  >();

  for (const row of rows) {
    if (row.kind !== 'expense') continue;
    const norm = normalizeSubscriptionCents(row.amountCents, row.frequency, row.interval);
    const prev = totalsByWs.get(row.workspaceId) ?? {
      activeCount: 0,
      monthlyCents: 0,
      yearlyCents: 0,
    };
    prev.activeCount += 1;
    prev.monthlyCents += norm.monthlyCents;
    prev.yearlyCents += norm.yearlyCents;
    totalsByWs.set(row.workspaceId, prev);
  }

  return userWorkspaces.map((ws) => {
    const totals = totalsByWs.get(ws.id) ?? { activeCount: 0, monthlyCents: 0, yearlyCents: 0 };
    return {
      workspaceId: ws.id,
      workspaceName: ws.name,
      workspaceType: ws.type,
      currency: ws.currency,
      ...totals,
    };
  });
}

async function validateAccountsAndSplits(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  workspaceId: string,
  input: UpsertRecurringRuleInput,
) {
  const accountIds =
    input.kind === 'transfer' && input.toAccountId
      ? [input.accountId, input.toAccountId]
      : [input.accountId];

  const foundAccounts = (await tx
    .select()
    .from(accounts)
    .where(and(eq(accounts.workspaceId, workspaceId), inArray(accounts.id, accountIds)))) as Array<{
    id: string;
    currency: string;
  }>;

  const fromAcc = foundAccounts.find((a) => a.id === input.accountId);
  if (!fromAcc) {
    throw new LedgerError('Account not found in active workspace', 404);
  }

  if (input.kind === 'transfer') {
    const toAcc = foundAccounts.find((a) => a.id === input.toAccountId);
    if (!toAcc) {
      throw new LedgerError('Destination account not found in active workspace', 404);
    }
    if (fromAcc.currency !== toAcc.currency) {
      throw new LedgerError('Scheduled transfers require matching account currencies', 400);
    }
    return { normalizedSplits: [] as Array<{ categoryId: string | null; amountCents: number; memo?: string | null }> };
  }

  const signedTotal = input.kind === 'expense' ? -input.amountCents : input.amountCents;
  const normalizedSplits =
    input.splits && input.splits.length > 0
      ? input.splits
      : [{ categoryId: input.categoryId ?? null, amountCents: signedTotal, memo: null }];

  const splitCheck = validateSplits(signedTotal, normalizedSplits);
  if (!splitCheck.ok) {
    throw new LedgerError(splitCheck.error, 400);
  }

  const categoryIds = Array.from(
    new Set(normalizedSplits.map((s) => s.categoryId).filter((id): id is string => id !== null)),
  );
  if (categoryIds.length > 0) {
    const foundCategories = (await tx
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.workspaceId, workspaceId), inArray(categories.id, categoryIds)))) as Array<{
      id: string;
    }>;
    if (foundCategories.length !== categoryIds.length) {
      throw new LedgerError('Category not found in active workspace', 404);
    }
  }

  return { normalizedSplits };
}

export async function createRecurringRule(
  workspaceId: string,
  userId: string,
  input: UpsertRecurringRuleInput,
): Promise<{ id: string }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const { normalizedSplits } = await validateAccountsAndSplits(tx, workspaceId, input);

    const rememberedCategoryId =
      normalizedSplits.length === 1 ? normalizedSplits[0].categoryId : null;
    const payeeId =
      input.kind === 'transfer'
        ? null
        : await upsertPayee(tx, workspaceId, input.payeeName, rememberedCategoryId);

    const [created] = await tx
      .insert(recurringRules)
      .values({
        workspaceId,
        name: input.name,
        kind: input.kind,
        accountId: input.accountId,
        transferAccountId: input.kind === 'transfer' ? input.toAccountId : null,
        amountCents: assertMinorUnits(input.amountCents),
        payeeId,
        memo: input.memo,
        frequency: input.frequency,
        interval: input.interval,
        startDate: input.startDate,
        nextDueDate: input.nextDueDate,
        endDate: input.endDate,
        autoPost: input.autoPost,
        status: input.status,
        createdBy: userId,
      })
      .returning({ id: recurringRules.id });

    if (normalizedSplits.length > 0) {
      await tx.insert(recurringRuleSplits).values(
        normalizedSplits.map((split, index) => ({
          recurringRuleId: created.id,
          categoryId: split.categoryId,
          amountCents: split.amountCents,
          memo: split.memo ?? null,
          sortOrder: index,
        })),
      );
    }

    if (input.subscription) {
      await tx.insert(subscriptionMetadata).values({
        recurringRuleId: created.id,
        providerUrl: input.subscription.providerUrl,
        reminderDaysBefore: input.subscription.reminderDaysBefore,
        autoRenew: input.subscription.autoRenew,
        cancelledAt: input.status === 'cancelled' ? todayIsoDate() : null,
        notes: input.subscription.notes,
      });
    }

    return { id: created.id };
  });
}

export async function updateRecurringRule(
  workspaceId: string,
  ruleId: string,
  input: UpsertRecurringRuleInput,
): Promise<{ id: string }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(recurringRules)
      .where(and(eq(recurringRules.id, ruleId), eq(recurringRules.workspaceId, workspaceId)))
      .limit(1);

    if (!existing) {
      throw new LedgerError('Recurring rule not found', 404);
    }

    const { normalizedSplits } = await validateAccountsAndSplits(tx, workspaceId, input);
    const rememberedCategoryId =
      normalizedSplits.length === 1 ? normalizedSplits[0].categoryId : null;
    const payeeId =
      input.kind === 'transfer'
        ? null
        : await upsertPayee(tx, workspaceId, input.payeeName, rememberedCategoryId);

    const now = new Date();
    await tx
      .update(recurringRules)
      .set({
        name: input.name,
        kind: input.kind,
        accountId: input.accountId,
        transferAccountId: input.kind === 'transfer' ? input.toAccountId : null,
        amountCents: assertMinorUnits(input.amountCents),
        payeeId,
        memo: input.memo,
        frequency: input.frequency,
        interval: input.interval,
        startDate: input.startDate,
        nextDueDate: input.nextDueDate,
        endDate: input.endDate,
        autoPost: input.autoPost,
        status: input.status,
        updatedAt: now,
      })
      .where(eq(recurringRules.id, ruleId));

    await tx
      .delete(recurringRuleSplits)
      .where(eq(recurringRuleSplits.recurringRuleId, ruleId));

    if (normalizedSplits.length > 0) {
      await tx.insert(recurringRuleSplits).values(
        normalizedSplits.map((split, index) => ({
          recurringRuleId: ruleId,
          categoryId: split.categoryId,
          amountCents: split.amountCents,
          memo: split.memo ?? null,
          sortOrder: index,
        })),
      );
    }

    if (input.subscription) {
      const [existingSub] = await tx
        .select()
        .from(subscriptionMetadata)
        .where(eq(subscriptionMetadata.recurringRuleId, ruleId))
        .limit(1);

      const cancelledAt =
        input.status === 'cancelled'
          ? (existingSub?.cancelledAt ?? todayIsoDate())
          : null;

      if (existingSub) {
        await tx
          .update(subscriptionMetadata)
          .set({
            providerUrl: input.subscription.providerUrl,
            reminderDaysBefore: input.subscription.reminderDaysBefore,
            autoRenew: input.subscription.autoRenew,
            cancelledAt,
            notes: input.subscription.notes,
            updatedAt: now,
          })
          .where(eq(subscriptionMetadata.recurringRuleId, ruleId));
      } else {
        await tx.insert(subscriptionMetadata).values({
          recurringRuleId: ruleId,
          providerUrl: input.subscription.providerUrl,
          reminderDaysBefore: input.subscription.reminderDaysBefore,
          autoRenew: input.subscription.autoRenew,
          cancelledAt,
          notes: input.subscription.notes,
        });
      }
    } else {
      await tx
        .delete(subscriptionMetadata)
        .where(eq(subscriptionMetadata.recurringRuleId, ruleId));
    }

    return { id: ruleId };
  });
}

export async function updateRecurringRuleStatus(
  workspaceId: string,
  ruleId: string,
  status: RecurringStatus,
): Promise<{ id: string; status: RecurringStatus }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(recurringRules)
      .where(and(eq(recurringRules.id, ruleId), eq(recurringRules.workspaceId, workspaceId)))
      .limit(1);

    if (!existing) {
      throw new LedgerError('Recurring rule not found', 404);
    }

    const now = new Date();
    await tx
      .update(recurringRules)
      .set({ status, updatedAt: now })
      .where(eq(recurringRules.id, ruleId));

    const [existingSub] = await tx
      .select()
      .from(subscriptionMetadata)
      .where(eq(subscriptionMetadata.recurringRuleId, ruleId))
      .limit(1);

    if (existingSub) {
      await tx
        .update(subscriptionMetadata)
        .set({
          cancelledAt:
            status === 'cancelled' ? (existingSub.cancelledAt ?? todayIsoDate()) : null,
          updatedAt: now,
        })
        .where(eq(subscriptionMetadata.recurringRuleId, ruleId));
    }

    return { id: ruleId, status };
  });
}

export async function deleteRecurringRule(
  workspaceId: string,
  ruleId: string,
): Promise<{ deleted: true }> {
  const db = getDb();
  const [deleted] = await db
    .delete(recurringRules)
    .where(and(eq(recurringRules.id, ruleId), eq(recurringRules.workspaceId, workspaceId)))
    .returning({ id: recurringRules.id });

  if (!deleted) {
    throw new LedgerError('Recurring rule not found', 404);
  }

  return { deleted: true };
}

export async function postRecurringOccurrence(
  workspaceId: string,
  userId: string,
  ruleId: string,
  options?: {
    date?: string;
    amountCents?: number;
    expectedNextDueDate?: string;
  },
): Promise<{ transactionId: string; nextDueDate: string }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [rule] = await tx
      .select()
      .from(recurringRules)
      .where(and(eq(recurringRules.id, ruleId), eq(recurringRules.workspaceId, workspaceId)))
      .limit(1);

    if (!rule) {
      throw new LedgerError('Recurring rule not found', 404);
    }
    if (rule.status !== 'active') {
      throw new LedgerError('Only active recurring rules can be posted', 400);
    }
    if (options?.expectedNextDueDate && rule.nextDueDate !== options.expectedNextDueDate) {
      throw new LedgerError('This occurrence was already posted or skipped', 409);
    }

    const postDate = options?.date ?? rule.nextDueDate;
    const postAmount = options?.amountCents ?? rule.amountCents;
    if (!Number.isSafeInteger(postAmount) || postAmount <= 0) {
      throw new LedgerError('Amount must be a positive integer in minor units', 400);
    }

    const anchorDay = parseIsoDateParts(rule.startDate).day;
    const advancedNextDueDate = stepOccurrenceDate(
      rule.nextDueDate,
      rule.frequency,
      rule.interval,
      anchorDay,
    );

    // Atomic optimistic lock on nextDueDate prevents double-posting on concurrent clicks
    const updatedRows = await tx
      .update(recurringRules)
      .set({ nextDueDate: advancedNextDueDate, updatedAt: new Date() })
      .where(
        and(
          eq(recurringRules.id, rule.id),
          eq(recurringRules.workspaceId, workspaceId),
          eq(recurringRules.nextDueDate, rule.nextDueDate),
        ),
      )
      .returning({ id: recurringRules.id });

    if (updatedRows.length === 0) {
      throw new LedgerError('This occurrence was already posted or skipped', 409);
    }

    if (rule.kind === 'transfer') {
      if (!rule.transferAccountId) {
        throw new LedgerError('Transfer rule is missing destination account', 400);
      }
      const created = await createTransactionInTx(tx, workspaceId, userId, {
        kind: 'transfer',
        accountId: rule.accountId,
        toAccountId: rule.transferAccountId,
        date: postDate,
        amountCents: postAmount,
        memo: rule.memo ?? rule.name,
        recurringRuleId: rule.id,
      });
      return { transactionId: created.id, nextDueDate: advancedNextDueDate };
    }

    const [splitRows, payeeRow] = await Promise.all([
      tx
        .select()
        .from(recurringRuleSplits)
        .where(eq(recurringRuleSplits.recurringRuleId, rule.id))
        .orderBy(asc(recurringRuleSplits.sortOrder)),
      rule.payeeId
        ? tx.select().from(payees).where(eq(payees.id, rule.payeeId)).limit(1)
        : Promise.resolve([]),
    ]);

    const payeeName = payeeRow[0]?.name ?? rule.name;
    const sign = rule.kind === 'expense' ? -1 : 1;

    // Preserve exact multi-splits when amount wasn't overridden; otherwise apply overridden amount to primary category
    const useRuleSplits = splitRows.length > 1 && postAmount === rule.amountCents;
    const created = await createTransactionInTx(tx, workspaceId, userId, {
      kind: rule.kind,
      accountId: rule.accountId,
      date: postDate,
      amountCents: postAmount,
      payeeName,
      memo: rule.memo ?? (payeeRow[0]?.name && payeeRow[0].name !== rule.name ? rule.name : null),
      categoryId: useRuleSplits ? null : (splitRows[0]?.categoryId ?? null),
      splits: useRuleSplits
        ? splitRows.map((s) => ({
            categoryId: s.categoryId,
            amountCents: s.amountCents,
            memo: s.memo,
          }))
        : [
            {
              categoryId: splitRows[0]?.categoryId ?? null,
              amountCents: postAmount * sign,
              memo: splitRows[0]?.memo ?? null,
            },
          ],
      recurringRuleId: rule.id,
    });

    return { transactionId: created.id, nextDueDate: advancedNextDueDate };
  });
}

export async function skipRecurringOccurrence(
  workspaceId: string,
  ruleId: string,
  expectedNextDueDate?: string,
): Promise<{ nextDueDate: string }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [rule] = await tx
      .select()
      .from(recurringRules)
      .where(and(eq(recurringRules.id, ruleId), eq(recurringRules.workspaceId, workspaceId)))
      .limit(1);

    if (!rule) {
      throw new LedgerError('Recurring rule not found', 404);
    }
    if (rule.status !== 'active') {
      throw new LedgerError('Only active recurring rules can be skipped', 400);
    }
    if (expectedNextDueDate && rule.nextDueDate !== expectedNextDueDate) {
      throw new LedgerError('This occurrence was already posted or skipped', 409);
    }

    const anchorDay = parseIsoDateParts(rule.startDate).day;
    const advancedNextDueDate = stepOccurrenceDate(
      rule.nextDueDate,
      rule.frequency,
      rule.interval,
      anchorDay,
    );

    const updated = await tx
      .update(recurringRules)
      .set({ nextDueDate: advancedNextDueDate, updatedAt: new Date() })
      .where(
        and(
          eq(recurringRules.id, rule.id),
          eq(recurringRules.workspaceId, workspaceId),
          eq(recurringRules.nextDueDate, rule.nextDueDate),
        ),
      )
      .returning({ id: recurringRules.id });

    if (updated.length === 0) {
      throw new LedgerError('This occurrence was already posted or skipped', 409);
    }

    return { nextDueDate: advancedNextDueDate };
  });
}

const MAX_AUTO_POST_CATCHUP_PER_RULE = 24;

/**
 * Lazily posts any active recurring rules with `autoPost = true` whose `nextDueDate <= today`.
 * Reuses `postRecurringOccurrence` with its optimistic `nextDueDate` lock so concurrent page
 * loads can never double-post the same occurrence.
 */
export async function processDueAutoPostRules(
  workspaceId: string,
  fallbackUserId: string,
  today = todayIsoDate(),
): Promise<number> {
  const db = getDb();
  const dueRules = await db
    .select({
      id: recurringRules.id,
      nextDueDate: recurringRules.nextDueDate,
      endDate: recurringRules.endDate,
      createdBy: recurringRules.createdBy,
    })
    .from(recurringRules)
    .where(
      and(
        eq(recurringRules.workspaceId, workspaceId),
        eq(recurringRules.status, 'active'),
        eq(recurringRules.autoPost, true),
        lte(recurringRules.nextDueDate, today),
      ),
    )
    .orderBy(asc(recurringRules.nextDueDate));

  let postedCount = 0;

  for (const rule of dueRules) {
    let cursor = rule.nextDueDate;
    for (let i = 0; i < MAX_AUTO_POST_CATCHUP_PER_RULE; i++) {
      if (cursor > today) break;
      if (rule.endDate && cursor > rule.endDate) break;
      try {
        const res = await postRecurringOccurrence(
          workspaceId,
          rule.createdBy ?? fallbackUserId,
          rule.id,
          { expectedNextDueDate: cursor },
        );
        postedCount += 1;
        if (res.nextDueDate <= cursor) break;
        cursor = res.nextDueDate;
      } catch (err) {
        // Concurrent request already posted/skipped this occurrence, or rule became invalid
        if (err instanceof LedgerError && (err.status === 409 || err.status === 400 || err.status === 404)) {
          break;
        }
        throw err;
      }
    }
  }

  return postedCount;
}

/**
 * Returns each active account's exact balance strictly before `gridStart`
 * (`openingBalanceCents + SUM(transactions WHERE date < gridStart)`).
 */
export async function getBalanceBeforeDateByAccount(
  workspaceId: string,
  activeAccounts: ReadonlyArray<{ id: string; openingBalanceCents: number }>,
  beforeDate: string,
): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  if (activeAccounts.length === 0) return result;

  const db = getDb();
  const sums = await db
    .select({
      accountId: transactions.accountId,
      txSum: sql<string>`COALESCE(SUM(${transactions.amountCents}), 0)::bigint`,
    })
    .from(transactions)
    .where(and(eq(transactions.workspaceId, workspaceId), lt(transactions.date, beforeDate)))
    .groupBy(transactions.accountId);

  const sumByAccount = new Map<string, bigint>();
  for (const row of sums) {
    sumByAccount.set(row.accountId, BigInt(row.txSum));
  }

  for (const acc of activeAccounts) {
    const total = BigInt(assertMinorUnits(acc.openingBalanceCents)) + (sumByAccount.get(acc.id) ?? 0n);
    result[acc.id] = assertMinorUnits(Number(total));
  }

  return result;
}
