import { and, asc, eq, gte, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  accounts,
  budgets,
  categories,
  recurringRules,
  savingsGoals,
  transactions,
  transactionSplits,
  type AccountType,
  type RecurringStatus,
  type SavingsGoalMode,
} from '@/db/schema';
import {
  createTransactionInTx,
  LedgerError,
  listAccountsWithBalances,
  type AccountWithBalance,
} from '@/lib/ledger/transactions';
import { assertMinorUnits } from '@/lib/money';
import { listRecurringRules, type RecurringRuleListItem } from '@/lib/recurring/rules';
import {
  computeAccountGoalAllocations,
  computeMonthlyBudgets,
  computeSafeToSpend,
  computeSavingsGoalProgress,
  computeScheduledMonthlyInflowsByAccount,
  currentYearMonth,
  monthDateRange,
  resolveGoalWithLinkedRule,
  type AccountGoalAllocation,
  type BudgetMonthSnapshot,
  type SafeToSpendResult,
  type SavingsGoalProgress,
} from './engine';
import type {
  CreateSavingsGoalInput,
  PatchBudgetInput,
  PatchSavingsGoalInput,
  ReleaseGoalInput,
  UpsertBudgetInput,
} from './parse-body';

export interface SavingsGoalView extends SavingsGoalProgress {
  id: string;
  workspaceId: string;
  name: string;
  mode: SavingsGoalMode;
  accountId: string | null;
  accountName: string | null;
  accountType: AccountType | null;
  accountCurrency: string | null;
  recurringRuleId: string | null;
  linkedRuleName: string | null;
  linkedRuleAccountId: string | null;
  linkedRuleAccountName: string | null;
  linkedRuleStatus: RecurringStatus | null;
  isSyncedToRule: boolean;
  targetAmountCents: number;
  earmarkedCents: number;
  monthlyContributionCents: number | null;
  targetDate: string | null;
  notes: string | null;
  isArchived: boolean;
  sortOrder: number;
}

export async function getBudgetMonthSnapshot(
  workspaceId: string,
  targetMonth: string,
  workspaceCurrency: string,
): Promise<BudgetMonthSnapshot> {
  const db = getDb();

  const [catRows, budgetRows] = await Promise.all([
    db
      .select()
      .from(categories)
      .where(eq(categories.workspaceId, workspaceId))
      .orderBy(asc(categories.sortOrder), asc(categories.name)),
    db
      .select()
      .from(budgets)
      .where(and(eq(budgets.workspaceId, workspaceId), lte(budgets.effectiveMonth, targetMonth)))
      .orderBy(asc(budgets.effectiveMonth)),
  ]);

  if (budgetRows.length === 0) {
    return computeMonthlyBudgets({
      targetMonth,
      categories: catRows,
      budgetRows: [],
      monthlySplits: [],
    });
  }

  let earliestMonth = budgetRows[0].effectiveMonth;
  for (const row of budgetRows) {
    if (row.effectiveMonth < earliestMonth) {
      earliestMonth = row.effectiveMonth;
    }
  }

  const { start: minStart } = monthDateRange(earliestMonth);
  const { end: monthEnd } = monthDateRange(targetMonth);

  const ymExpr = sql<string>`substr(${transactions.date}::text, 1, 7)`;
  const splitRows = await db
    .select({
      categoryId: transactionSplits.categoryId,
      yearMonth: ymExpr,
      netAmountCents: sql<string>`COALESCE(SUM(${transactionSplits.amountCents}), 0)::bigint`,
    })
    .from(transactionSplits)
    .innerJoin(transactions, eq(transactions.id, transactionSplits.transactionId))
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(
      and(
        eq(transactions.workspaceId, workspaceId),
        isNull(transactions.transferGroupId),
        eq(accounts.currency, workspaceCurrency),
        isNotNull(transactionSplits.categoryId),
        gte(transactions.date, minStart),
        lte(transactions.date, monthEnd),
      ),
    )
    .groupBy(transactionSplits.categoryId, ymExpr);

  const monthlySplits = splitRows
    .filter((r): r is { categoryId: string; yearMonth: string; netAmountCents: string } =>
      r.categoryId !== null,
    )
    .map((r) => ({
      categoryId: r.categoryId,
      yearMonth: r.yearMonth,
      netAmountCents: assertMinorUnits(Number(BigInt(r.netAmountCents))),
    }));

  return computeMonthlyBudgets({
    targetMonth,
    categories: catRows,
    budgetRows,
    monthlySplits,
  });
}

export async function upsertBudget(
  workspaceId: string,
  input: UpsertBudgetInput,
): Promise<{ id: string }> {
  const db = getDb();

  const [cat] = await db
    .select({ id: categories.id, kind: categories.kind })
    .from(categories)
    .where(and(eq(categories.id, input.categoryId), eq(categories.workspaceId, workspaceId)))
    .limit(1);

  if (!cat) {
    throw new LedgerError('Category not found in active workspace', 404);
  }
  if (cat.kind !== 'expense') {
    throw new LedgerError('Only expense categories can be budgeted', 400);
  }

  const now = new Date();
  const [saved] = await db
    .insert(budgets)
    .values({
      workspaceId,
      categoryId: input.categoryId,
      effectiveMonth: input.effectiveMonth,
      amountCents: assertMinorUnits(input.amountCents),
      rollover: input.rollover,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [budgets.workspaceId, budgets.categoryId, budgets.effectiveMonth],
      set: {
        amountCents: assertMinorUnits(input.amountCents),
        rollover: input.rollover,
        updatedAt: now,
      },
    })
    .returning({ id: budgets.id });

  return { id: saved.id };
}

export async function updateBudget(
  workspaceId: string,
  budgetId: string,
  input: PatchBudgetInput,
): Promise<{ id: string }> {
  const db = getDb();

  const setFields: Partial<typeof budgets.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.amountCents !== undefined) {
    setFields.amountCents = assertMinorUnits(input.amountCents);
  }
  if (input.rollover !== undefined) {
    setFields.rollover = input.rollover;
  }

  const [updated] = await db
    .update(budgets)
    .set(setFields)
    .where(and(eq(budgets.id, budgetId), eq(budgets.workspaceId, workspaceId)))
    .returning({ id: budgets.id });

  if (!updated) {
    throw new LedgerError('Budget not found', 404);
  }

  return { id: updated.id };
}

export async function deleteBudget(
  workspaceId: string,
  budgetId: string,
): Promise<{ deleted: true }> {
  const db = getDb();
  const [deleted] = await db
    .delete(budgets)
    .where(and(eq(budgets.id, budgetId), eq(budgets.workspaceId, workspaceId)))
    .returning({ id: budgets.id });

  if (!deleted) {
    throw new LedgerError('Budget not found', 404);
  }

  return { deleted: true };
}

export async function listSavingsGoals(
  workspaceId: string,
  today: string,
  options?: {
    includeArchived?: boolean;
    preloadedAccounts?: ReadonlyArray<AccountWithBalance>;
    preloadedRules?: ReadonlyArray<RecurringRuleListItem>;
  },
): Promise<SavingsGoalView[]> {
  const db = getDb();
  const whereClause = options?.includeArchived
    ? eq(savingsGoals.workspaceId, workspaceId)
    : and(eq(savingsGoals.workspaceId, workspaceId), eq(savingsGoals.isArchived, false));

  const [goalRows, wsAccounts, wsRules] = await Promise.all([
    db
      .select()
      .from(savingsGoals)
      .where(whereClause)
      .orderBy(asc(savingsGoals.isArchived), asc(savingsGoals.sortOrder), asc(savingsGoals.name)),
    options?.preloadedAccounts
      ? Promise.resolve(options.preloadedAccounts)
      : listAccountsWithBalances(workspaceId, true),
    options?.preloadedRules
      ? Promise.resolve(options.preloadedRules)
      : listRecurringRules(workspaceId),
  ]);

  if (goalRows.length === 0) return [];

  const accountMap = new Map(wsAccounts.map((a) => [a.id, a]));
  const ruleMap = new Map(wsRules.map((r) => [r.id, r]));
  const scheduledInflows = computeScheduledMonthlyInflowsByAccount(wsRules);

  return goalRows.map((goal) => {
    const acc = goal.accountId ? accountMap.get(goal.accountId) : undefined;
    const linkedRule = goal.recurringRuleId ? ruleMap.get(goal.recurringRuleId) : undefined;
    const resolved = resolveGoalWithLinkedRule(goal, linkedRule);
    const progress = computeSavingsGoalProgress({
      goal: {
        mode: goal.mode,
        targetAmountCents: resolved.targetAmountCents,
        earmarkedCents: goal.earmarkedCents,
        monthlyContributionCents: resolved.monthlyContributionCents,
        targetDate: resolved.targetDate,
      },
      today,
      accountBalanceCents: acc ? acc.currentBalanceCents : null,
      scheduledMonthlyTransferCents: acc ? (scheduledInflows.get(acc.id) ?? 0) : 0,
    });

    return {
      id: goal.id,
      workspaceId: goal.workspaceId,
      name: goal.name,
      mode: goal.mode,
      accountId: goal.accountId,
      accountName: acc?.name ?? null,
      accountType: acc?.type ?? null,
      accountCurrency: acc?.currency ?? null,
      recurringRuleId: goal.recurringRuleId,
      linkedRuleName: linkedRule?.name ?? null,
      linkedRuleAccountId: linkedRule?.accountId ?? null,
      linkedRuleAccountName: linkedRule?.accountName ?? null,
      linkedRuleStatus: linkedRule?.status ?? null,
      isSyncedToRule: resolved.isSyncedToRule,
      targetAmountCents: resolved.targetAmountCents,
      earmarkedCents: goal.earmarkedCents,
      monthlyContributionCents: resolved.monthlyContributionCents,
      targetDate: resolved.targetDate,
      notes: goal.notes,
      isArchived: goal.isArchived,
      sortOrder: goal.sortOrder,
      ...progress,
    };
  });
}

export async function listAccountGoalAllocationsMap(
  workspaceId: string,
  wsAccounts: ReadonlyArray<{ id: string; currentBalanceCents: number }>,
): Promise<Map<string, AccountGoalAllocation>> {
  if (wsAccounts.length === 0) return new Map();
  const db = getDb();
  const activeVirtual = await db
    .select({
      mode: savingsGoals.mode,
      accountId: savingsGoals.accountId,
      earmarkedCents: savingsGoals.earmarkedCents,
      isArchived: savingsGoals.isArchived,
    })
    .from(savingsGoals)
    .where(
      and(
        eq(savingsGoals.workspaceId, workspaceId),
        eq(savingsGoals.isArchived, false),
        eq(savingsGoals.mode, 'virtual'),
        isNotNull(savingsGoals.accountId),
      ),
    );

  return computeAccountGoalAllocations(wsAccounts, activeVirtual);
}

async function assertAccountInWorkspace(workspaceId: string, accountId: string): Promise<void> {
  const db = getDb();
  const [acc] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.workspaceId, workspaceId)))
    .limit(1);
  if (!acc) {
    throw new LedgerError('Account not found in active workspace', 404);
  }
}

async function assertExpenseRuleInWorkspace(
  workspaceId: string,
  recurringRuleId: string,
): Promise<void> {
  const db = getDb();
  const [rule] = await db
    .select({ id: recurringRules.id, kind: recurringRules.kind })
    .from(recurringRules)
    .where(and(eq(recurringRules.id, recurringRuleId), eq(recurringRules.workspaceId, workspaceId)))
    .limit(1);
  if (!rule) {
    throw new LedgerError('Recurring rule not found in active workspace', 404);
  }
  if (rule.kind !== 'expense') {
    throw new LedgerError('Only recurring expenses/subscriptions can be linked to a goal', 400);
  }
}

export async function createSavingsGoal(
  workspaceId: string,
  input: CreateSavingsGoalInput,
): Promise<{ id: string }> {
  if (input.accountId) {
    await assertAccountInWorkspace(workspaceId, input.accountId);
  }
  if (input.recurringRuleId) {
    await assertExpenseRuleInWorkspace(workspaceId, input.recurringRuleId);
  }

  const db = getDb();
  const [created] = await db
    .insert(savingsGoals)
    .values({
      workspaceId,
      name: input.name,
      mode: input.mode,
      accountId: input.accountId,
      recurringRuleId: input.recurringRuleId,
      targetAmountCents: assertMinorUnits(input.targetAmountCents),
      earmarkedCents: input.mode === 'virtual' ? assertMinorUnits(input.earmarkedCents) : 0,
      monthlyContributionCents: input.monthlyContributionCents,
      targetDate: input.targetDate,
      notes: input.notes,
    })
    .returning({ id: savingsGoals.id });

  return { id: created.id };
}

export async function updateSavingsGoal(
  workspaceId: string,
  goalId: string,
  input: PatchSavingsGoalInput,
): Promise<{ id: string; earmarkedCents: number }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(savingsGoals)
      .where(and(eq(savingsGoals.id, goalId), eq(savingsGoals.workspaceId, workspaceId)))
      .limit(1);

    if (!existing) {
      throw new LedgerError('Savings goal not found', 404);
    }

    const nextMode = input.mode ?? existing.mode;
    const nextAccountId =
      input.accountId !== undefined ? input.accountId : existing.accountId;
    const nextRecurringRuleId =
      input.recurringRuleId !== undefined ? input.recurringRuleId : existing.recurringRuleId;

    if (nextMode === 'linked' && !nextAccountId) {
      throw new LedgerError('Linked goals require an account', 400);
    }
    if (nextAccountId && nextAccountId !== existing.accountId) {
      const [acc] = await tx
        .select({ id: accounts.id })
        .from(accounts)
        .where(and(eq(accounts.id, nextAccountId), eq(accounts.workspaceId, workspaceId)))
        .limit(1);
      if (!acc) {
        throw new LedgerError('Account not found in active workspace', 404);
      }
    }
    if (nextRecurringRuleId && nextRecurringRuleId !== existing.recurringRuleId) {
      const [rule] = await tx
        .select({ id: recurringRules.id, kind: recurringRules.kind })
        .from(recurringRules)
        .where(
          and(eq(recurringRules.id, nextRecurringRuleId), eq(recurringRules.workspaceId, workspaceId)),
        )
        .limit(1);
      if (!rule) {
        throw new LedgerError('Recurring rule not found in active workspace', 404);
      }
      if (rule.kind !== 'expense') {
        throw new LedgerError('Only recurring expenses/subscriptions can be linked to a goal', 400);
      }
    }

    let nextEarmarked = existing.earmarkedCents;
    if (nextMode === 'linked') {
      if (input.earmarkDeltaCents !== undefined) {
        throw new LedgerError('Cannot adjust earmark on an account-linked goal', 400);
      }
      nextEarmarked = 0;
    } else if (input.earmarkDeltaCents !== undefined) {
      const computed = BigInt(existing.earmarkedCents) + BigInt(assertMinorUnits(input.earmarkDeltaCents));
      if (computed < 0n) {
        throw new LedgerError('Cannot release more than currently earmarked', 400);
      }
      nextEarmarked = assertMinorUnits(Number(computed));
    } else if (input.earmarkedCents !== undefined) {
      nextEarmarked = assertMinorUnits(input.earmarkedCents);
    }

    const [updated] = await tx
      .update(savingsGoals)
      .set({
        name: input.name ?? existing.name,
        mode: nextMode,
        accountId: nextAccountId,
        recurringRuleId: nextRecurringRuleId,
        targetAmountCents:
          input.targetAmountCents !== undefined
            ? assertMinorUnits(input.targetAmountCents)
            : existing.targetAmountCents,
        earmarkedCents: nextEarmarked,
        monthlyContributionCents:
          input.monthlyContributionCents !== undefined
            ? input.monthlyContributionCents
            : existing.monthlyContributionCents,
        targetDate: input.targetDate !== undefined ? input.targetDate : existing.targetDate,
        notes: input.notes !== undefined ? input.notes : existing.notes,
        isArchived: input.isArchived !== undefined ? input.isArchived : existing.isArchived,
        updatedAt: new Date(),
      })
      .where(eq(savingsGoals.id, goalId))
      .returning({ id: savingsGoals.id, earmarkedCents: savingsGoals.earmarkedCents });

    return updated;
  });
}

/**
 * Releases part or all of a virtual goal's earmarked balance, optionally creating a real linked
 * ledger transfer from the goal's assigned account to a destination account in one atomic DB transaction.
 */
export async function releaseSavingsGoal(
  workspaceId: string,
  userId: string,
  goalId: string,
  input: ReleaseGoalInput,
): Promise<{ id: string; earmarkedCents: number; transactionId: string | null }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [goal] = await tx
      .select()
      .from(savingsGoals)
      .where(and(eq(savingsGoals.id, goalId), eq(savingsGoals.workspaceId, workspaceId)))
      .limit(1);

    if (!goal) {
      throw new LedgerError('Savings goal not found', 404);
    }
    if (goal.mode !== 'virtual') {
      throw new LedgerError('Release only applies to virtual earmarked goals', 400);
    }
    if (goal.isArchived) {
      throw new LedgerError('Cannot release from an archived goal', 400);
    }

    const amount = assertMinorUnits(input.amountCents);
    if (input.transferToAccountId && !goal.accountId) {
      throw new LedgerError('Assign a source account to this goal before transferring', 400);
    }

    // Atomic balance guard prevents concurrent double-releases below zero
    const [updated] = await tx
      .update(savingsGoals)
      .set({
        earmarkedCents: sql`${savingsGoals.earmarkedCents} - ${amount}`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(savingsGoals.id, goalId),
          eq(savingsGoals.workspaceId, workspaceId),
          gte(savingsGoals.earmarkedCents, amount),
        ),
      )
      .returning({ id: savingsGoals.id, earmarkedCents: savingsGoals.earmarkedCents });

    if (!updated) {
      throw new LedgerError('Cannot release more than currently earmarked', 400);
    }

    let transactionId: string | null = null;
    if (input.transferToAccountId && goal.accountId) {
      const created = await createTransactionInTx(tx, workspaceId, userId, {
        kind: 'transfer',
        accountId: goal.accountId,
        toAccountId: input.transferToAccountId,
        date: input.date,
        amountCents: amount,
        memo: input.memo ?? `Goal: ${goal.name}`,
      });
      transactionId = created.id;
    }

    return { id: updated.id, earmarkedCents: updated.earmarkedCents, transactionId };
  });
}

/**
 * Adds each active virtual goal's `monthlyContributionCents` to its `earmarkedCents` in one transaction.
 */
export async function fundMonthlyVirtualGoals(
  workspaceId: string,
  accountId?: string | null,
): Promise<{ fundedCount: number; totalAddedCents: number }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const conditions = [
      eq(savingsGoals.workspaceId, workspaceId),
      eq(savingsGoals.isArchived, false),
      eq(savingsGoals.mode, 'virtual'),
      isNotNull(savingsGoals.monthlyContributionCents),
      sql`${savingsGoals.monthlyContributionCents} > 0`,
    ];
    if (accountId) {
      conditions.push(eq(savingsGoals.accountId, accountId));
    }

    const targets = await tx
      .select({
        id: savingsGoals.id,
        monthlyContributionCents: savingsGoals.monthlyContributionCents,
      })
      .from(savingsGoals)
      .where(and(...conditions));

    if (targets.length === 0) {
      return { fundedCount: 0, totalAddedCents: 0 };
    }

    let totalAdded = 0n;
    const now = new Date();
    for (const g of targets) {
      const step = assertMinorUnits(g.monthlyContributionCents ?? 0);
      if (step <= 0) continue;
      await tx
        .update(savingsGoals)
        .set({
          earmarkedCents: sql`${savingsGoals.earmarkedCents} + ${step}`,
          updatedAt: now,
        })
        .where(eq(savingsGoals.id, g.id));
      totalAdded += BigInt(step);
    }

    return {
      fundedCount: targets.length,
      totalAddedCents: assertMinorUnits(Number(totalAdded)),
    };
  });
}

export async function deleteSavingsGoal(
  workspaceId: string,
  goalId: string,
): Promise<{ deleted: true }> {
  const db = getDb();
  const [deleted] = await db
    .delete(savingsGoals)
    .where(and(eq(savingsGoals.id, goalId), eq(savingsGoals.workspaceId, workspaceId)))
    .returning({ id: savingsGoals.id });

  if (!deleted) {
    throw new LedgerError('Savings goal not found', 404);
  }

  return { deleted: true };
}

export async function getSafeToSpendSummary(
  workspaceId: string,
  today: string,
  workspaceCurrency: string,
  lowBalanceThresholdCents: number,
  preloaded?: {
    accounts?: ReadonlyArray<AccountWithBalance>;
    rules?: ReadonlyArray<RecurringRuleListItem>;
    budgetSnapshot?: BudgetMonthSnapshot;
    goals?: ReadonlyArray<SavingsGoalView>;
  },
): Promise<SafeToSpendResult> {
  const db = getDb();
  const currentYm = currentYearMonth(today);

  const [wsAccounts, wsCategories, wsRules, budgetSnapshot, wsGoals] = await Promise.all([
    preloaded?.accounts
      ? Promise.resolve(preloaded.accounts)
      : listAccountsWithBalances(workspaceId, false),
    db
      .select({ id: categories.id, parentId: categories.parentId })
      .from(categories)
      .where(eq(categories.workspaceId, workspaceId)),
    preloaded?.rules ? Promise.resolve(preloaded.rules) : listRecurringRules(workspaceId),
    preloaded?.budgetSnapshot && preloaded.budgetSnapshot.month === currentYm
      ? Promise.resolve(preloaded.budgetSnapshot)
      : getBudgetMonthSnapshot(workspaceId, currentYm, workspaceCurrency),
    preloaded?.goals
      ? Promise.resolve(preloaded.goals)
      : listSavingsGoals(workspaceId, today, { includeArchived: false }),
  ]);

  return computeSafeToSpend({
    today,
    workspaceCurrency,
    lowBalanceThresholdCents,
    accounts: wsAccounts,
    categories: wsCategories,
    rules: wsRules,
    budgetSnapshot,
    goals: wsGoals,
  });
}
