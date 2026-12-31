import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  accounts,
  categories,
  payees,
  transactions,
  transactionSplits,
  type Account,
} from '@/db/schema';
import { assertMinorUnits } from '@/lib/money';
import { computeAccountBalance, computeRunningBalances, validateSplits } from './balance';
import { normalizeName } from './validation';

export class LedgerError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface AccountWithBalance extends Account {
  currentBalanceCents: number;
}

export interface TransactionSplitView {
  id: string;
  categoryId: string | null;
  categoryName: string | null;
  amountCents: number;
  memo: string | null;
}

export interface TransactionListItem {
  id: string;
  workspaceId: string;
  accountId: string;
  accountName: string;
  accountCurrency: string;
  date: string;
  amountCents: number;
  payeeId: string | null;
  payeeName: string | null;
  memo: string | null;
  transferGroupId: string | null;
  transferAccountId: string | null;
  transferAccountName: string | null;
  createdAt: string;
  splits: TransactionSplitView[];
  runningBalanceCents: number | null;
}

export interface CreateStandardTransactionInput {
  kind: 'expense' | 'income';
  accountId: string;
  date: string;
  amountCents: number; // positive magnitude; signed automatically by kind unless splits provided
  payeeName?: string | null;
  memo?: string | null;
  categoryId?: string | null;
  splits?: Array<{
    categoryId: string | null;
    amountCents: number; // signed minor units
    memo?: string | null;
  }>;
}

export interface CreateTransferInput {
  kind: 'transfer';
  accountId: string; // source (outflow)
  toAccountId: string; // destination (inflow)
  date: string;
  amountCents: number; // positive minor units
  memo?: string | null;
}

export type CreateTransactionInput = CreateStandardTransactionInput | CreateTransferInput;

export interface ListTransactionsFilter {
  workspaceId: string;
  accountId?: string | null;
  q?: string | null;
  from?: string | null;
  to?: string | null;
  limit?: number;
}

export async function listAccountsWithBalances(
  workspaceId: string,
  includeArchived = false,
): Promise<AccountWithBalance[]> {
  const db = getDb();
  const whereClause = includeArchived
    ? eq(accounts.workspaceId, workspaceId)
    : and(eq(accounts.workspaceId, workspaceId), eq(accounts.isArchived, false));

  const accountRows = await db
    .select()
    .from(accounts)
    .where(whereClause)
    .orderBy(asc(accounts.isArchived), asc(accounts.sortOrder), asc(accounts.name));

  if (accountRows.length === 0) {
    return [];
  }

  const sums = await db
    .select({
      accountId: transactions.accountId,
      txSum: sql<string>`COALESCE(SUM(${transactions.amountCents}), 0)::bigint`,
    })
    .from(transactions)
    .where(eq(transactions.workspaceId, workspaceId))
    .groupBy(transactions.accountId);

  const sumByAccount = new Map<string, number>();
  for (const row of sums) {
    sumByAccount.set(row.accountId, assertMinorUnits(Number(BigInt(row.txSum))));
  }

  return accountRows.map((acc) => ({
    ...acc,
    currentBalanceCents: computeAccountBalance(
      acc.openingBalanceCents,
      [sumByAccount.get(acc.id) ?? 0],
    ),
  }));
}

export async function listTransactions(
  filter: ListTransactionsFilter,
): Promise<TransactionListItem[]> {
  const db = getDb();
  const conditions = [eq(transactions.workspaceId, filter.workspaceId)];

  if (filter.accountId) {
    conditions.push(eq(transactions.accountId, filter.accountId));
  }
  if (filter.from) {
    conditions.push(gte(transactions.date, filter.from));
  }
  if (filter.to) {
    conditions.push(lte(transactions.date, filter.to));
  }

  const limit = Math.min(Math.max(filter.limit ?? 200, 1), 500);

  const [txRows, wsAccounts, wsCategories, wsPayees] = await Promise.all([
    db
      .select()
      .from(transactions)
      .where(and(...conditions))
      .orderBy(desc(transactions.date), desc(transactions.createdAt), desc(transactions.id))
      .limit(limit),
    db.select().from(accounts).where(eq(accounts.workspaceId, filter.workspaceId)),
    db.select().from(categories).where(eq(categories.workspaceId, filter.workspaceId)),
    db.select().from(payees).where(eq(payees.workspaceId, filter.workspaceId)),
  ]);

  const accountMap = new Map(wsAccounts.map((a) => [a.id, a]));
  const categoryMap = new Map(wsCategories.map((c) => [c.id, c]));
  const payeeMap = new Map(wsPayees.map((p) => [p.id, p]));

  const txIds = txRows.map((t) => t.id);
  const splitRows =
    txIds.length > 0
      ? await db
          .select()
          .from(transactionSplits)
          .where(inArray(transactionSplits.transactionId, txIds))
          .orderBy(asc(transactionSplits.sortOrder))
      : [];

  const splitsByTx = new Map<string, TransactionSplitView[]>();
  for (const s of splitRows) {
    const list = splitsByTx.get(s.transactionId) ?? [];
    list.push({
      id: s.id,
      categoryId: s.categoryId,
      categoryName: s.categoryId ? categoryMap.get(s.categoryId)?.name ?? null : null,
      amountCents: s.amountCents,
      memo: s.memo,
    });
    splitsByTx.set(s.transactionId, list);
  }

  // Compute running balance only when scoped to a single account (using all account rows for accuracy).
  let runningByTxId: Map<string, number> | null = null;
  if (filter.accountId) {
    const targetAccount = accountMap.get(filter.accountId);
    if (targetAccount) {
      const allAccountEntries = await db
        .select({
          id: transactions.id,
          date: transactions.date,
          createdAt: transactions.createdAt,
          amountCents: transactions.amountCents,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.workspaceId, filter.workspaceId),
            eq(transactions.accountId, filter.accountId),
          ),
        );
      runningByTxId = computeRunningBalances(targetAccount.openingBalanceCents, allAccountEntries);
    }
  }

  const needle = filter.q?.trim().toLowerCase() ?? '';

  const items: TransactionListItem[] = [];
  for (const tx of txRows) {
    const acc = accountMap.get(tx.accountId);
    if (!acc) continue;
    const payee = tx.payeeId ? payeeMap.get(tx.payeeId) : undefined;
    const transferAcc = tx.transferAccountId ? accountMap.get(tx.transferAccountId) : undefined;
    const splits = splitsByTx.get(tx.id) ?? [];

    if (needle) {
      const haystack = [
        payee?.name ?? '',
        tx.memo ?? '',
        acc.name,
        transferAcc?.name ?? '',
        ...splits.map((s) => `${s.categoryName ?? ''} ${s.memo ?? ''}`),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(needle)) {
        continue;
      }
    }

    items.push({
      id: tx.id,
      workspaceId: tx.workspaceId,
      accountId: tx.accountId,
      accountName: acc.name,
      accountCurrency: acc.currency,
      date: tx.date,
      amountCents: tx.amountCents,
      payeeId: tx.payeeId,
      payeeName: payee?.name ?? null,
      memo: tx.memo,
      transferGroupId: tx.transferGroupId,
      transferAccountId: tx.transferAccountId,
      transferAccountName: transferAcc?.name ?? null,
      createdAt: tx.createdAt.toISOString(),
      splits,
      runningBalanceCents: runningByTxId?.get(tx.id) ?? null,
    });
  }

  return items;
}

export async function createTransaction(
  workspaceId: string,
  userId: string,
  input: CreateTransactionInput,
): Promise<{ id: string; transferGroupId: string | null }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    if (input.kind === 'transfer') {
      if (input.accountId === input.toAccountId) {
        throw new LedgerError('Transfer source and destination accounts must be different', 400);
      }
      const absAmount = assertMinorUnits(input.amountCents);
      if (absAmount <= 0) {
        throw new LedgerError('Transfer amount must be positive', 400);
      }

      const matchedAccounts = await tx
        .select()
        .from(accounts)
        .where(
          and(
            eq(accounts.workspaceId, workspaceId),
            inArray(accounts.id, [input.accountId, input.toAccountId]),
          ),
        );

      const fromAcc = matchedAccounts.find((a) => a.id === input.accountId);
      const toAcc = matchedAccounts.find((a) => a.id === input.toAccountId);
      if (!fromAcc || !toAcc) {
        throw new LedgerError('Account not found in active workspace', 404);
      }
      if (fromAcc.currency !== toAcc.currency) {
        throw new LedgerError('Transfers require matching account currencies in Phase 1', 400);
      }

      const transferGroupId = randomUUID();
      const memo = input.memo ?? null;

      const [outLeg] = await tx
        .insert(transactions)
        .values({
          workspaceId,
          accountId: fromAcc.id,
          date: input.date,
          amountCents: -absAmount,
          payeeId: null,
          memo,
          transferGroupId,
          transferAccountId: toAcc.id,
          createdBy: userId,
        })
        .returning({ id: transactions.id });

      const [inLeg] = await tx
        .insert(transactions)
        .values({
          workspaceId,
          accountId: toAcc.id,
          date: input.date,
          amountCents: absAmount,
          payeeId: null,
          memo,
          transferGroupId,
          transferAccountId: fromAcc.id,
          createdBy: userId,
        })
        .returning({ id: transactions.id });

      await tx.insert(transactionSplits).values([
        {
          transactionId: outLeg.id,
          categoryId: null,
          amountCents: -absAmount,
          memo: null,
          sortOrder: 0,
        },
        {
          transactionId: inLeg.id,
          categoryId: null,
          amountCents: absAmount,
          memo: null,
          sortOrder: 0,
        },
      ]);

      return { id: outLeg.id, transferGroupId };
    }

    // Standard expense or income (single category or multi-split)
    const [account] = await tx
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, input.accountId), eq(accounts.workspaceId, workspaceId)))
      .limit(1);
    if (!account) {
      throw new LedgerError('Account not found in active workspace', 404);
    }

    const rawMagnitude = assertMinorUnits(input.amountCents);
    if (rawMagnitude <= 0) {
      throw new LedgerError('Transaction amount must be positive', 400);
    }
    const signedTotal = input.kind === 'expense' ? -rawMagnitude : rawMagnitude;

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
      const foundCategories = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.workspaceId, workspaceId), inArray(categories.id, categoryIds)));
      if (foundCategories.length !== categoryIds.length) {
        throw new LedgerError('Category not found in active workspace', 404);
      }
    }

    const rememberedCategoryId =
      normalizedSplits.length === 1 ? normalizedSplits[0].categoryId : null;
    const payeeId = await upsertPayee(tx, workspaceId, input.payeeName ?? null, rememberedCategoryId);

    const [created] = await tx
      .insert(transactions)
      .values({
        workspaceId,
        accountId: account.id,
        date: input.date,
        amountCents: signedTotal,
        payeeId,
        memo: input.memo ?? null,
        transferGroupId: null,
        transferAccountId: null,
        createdBy: userId,
      })
      .returning({ id: transactions.id });

    await tx.insert(transactionSplits).values(
      normalizedSplits.map((split, index) => ({
        transactionId: created.id,
        categoryId: split.categoryId,
        amountCents: split.amountCents,
        memo: split.memo ?? null,
        sortOrder: index,
      })),
    );

    return { id: created.id, transferGroupId: null };
  });
}

export async function updateTransaction(
  workspaceId: string,
  transactionId: string,
  input: CreateTransactionInput,
): Promise<{ id: string; transferGroupId: string | null }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, transactionId), eq(transactions.workspaceId, workspaceId)))
      .limit(1);

    if (!existing) {
      throw new LedgerError('Transaction not found', 404);
    }

    const now = new Date();

    if (existing.transferGroupId) {
      if (input.kind !== 'transfer') {
        throw new LedgerError('Cannot convert a linked transfer into a regular transaction', 400);
      }
      if (input.accountId === input.toAccountId) {
        throw new LedgerError('Transfer source and destination accounts must be different', 400);
      }
      const absAmount = assertMinorUnits(input.amountCents);
      if (absAmount <= 0) {
        throw new LedgerError('Transfer amount must be positive', 400);
      }

      const matchedAccounts = await tx
        .select()
        .from(accounts)
        .where(
          and(
            eq(accounts.workspaceId, workspaceId),
            inArray(accounts.id, [input.accountId, input.toAccountId]),
          ),
        );
      const fromAcc = matchedAccounts.find((a) => a.id === input.accountId);
      const toAcc = matchedAccounts.find((a) => a.id === input.toAccountId);
      if (!fromAcc || !toAcc) {
        throw new LedgerError('Account not found in active workspace', 404);
      }
      if (fromAcc.currency !== toAcc.currency) {
        throw new LedgerError('Transfers require matching account currencies in Phase 1', 400);
      }

      const legs = await tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.workspaceId, workspaceId),
            eq(transactions.transferGroupId, existing.transferGroupId),
          ),
        );

      const outLeg = legs.find((l) => l.amountCents < 0) ?? legs[0];
      const inLeg = legs.find((l) => l.id !== outLeg.id);
      if (!outLeg || !inLeg) {
        throw new LedgerError('Transfer pair is incomplete', 500);
      }

      await tx
        .update(transactions)
        .set({
          accountId: fromAcc.id,
          transferAccountId: toAcc.id,
          date: input.date,
          amountCents: -absAmount,
          memo: input.memo ?? null,
          updatedAt: now,
        })
        .where(eq(transactions.id, outLeg.id));

      await tx
        .update(transactions)
        .set({
          accountId: toAcc.id,
          transferAccountId: fromAcc.id,
          date: input.date,
          amountCents: absAmount,
          memo: input.memo ?? null,
          updatedAt: now,
        })
        .where(eq(transactions.id, inLeg.id));

      await tx
        .delete(transactionSplits)
        .where(inArray(transactionSplits.transactionId, [outLeg.id, inLeg.id]));

      await tx.insert(transactionSplits).values([
        {
          transactionId: outLeg.id,
          categoryId: null,
          amountCents: -absAmount,
          memo: null,
          sortOrder: 0,
        },
        {
          transactionId: inLeg.id,
          categoryId: null,
          amountCents: absAmount,
          memo: null,
          sortOrder: 0,
        },
      ]);

      return { id: outLeg.id, transferGroupId: existing.transferGroupId };
    }

    if (input.kind === 'transfer') {
      throw new LedgerError('Cannot convert a regular transaction into a linked transfer', 400);
    }

    const [account] = await tx
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, input.accountId), eq(accounts.workspaceId, workspaceId)))
      .limit(1);
    if (!account) {
      throw new LedgerError('Account not found in active workspace', 404);
    }

    const rawMagnitude = assertMinorUnits(input.amountCents);
    if (rawMagnitude <= 0) {
      throw new LedgerError('Transaction amount must be positive', 400);
    }
    const signedTotal = input.kind === 'expense' ? -rawMagnitude : rawMagnitude;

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
      const foundCategories = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.workspaceId, workspaceId), inArray(categories.id, categoryIds)));
      if (foundCategories.length !== categoryIds.length) {
        throw new LedgerError('Category not found in active workspace', 404);
      }
    }

    const rememberedCategoryId =
      normalizedSplits.length === 1 ? normalizedSplits[0].categoryId : null;
    const payeeId = await upsertPayee(tx, workspaceId, input.payeeName ?? null, rememberedCategoryId);

    await tx
      .update(transactions)
      .set({
        accountId: account.id,
        date: input.date,
        amountCents: signedTotal,
        payeeId,
        memo: input.memo ?? null,
        updatedAt: now,
      })
      .where(eq(transactions.id, existing.id));

    await tx.delete(transactionSplits).where(eq(transactionSplits.transactionId, existing.id));
    await tx.insert(transactionSplits).values(
      normalizedSplits.map((split, index) => ({
        transactionId: existing.id,
        categoryId: split.categoryId,
        amountCents: split.amountCents,
        memo: split.memo ?? null,
        sortOrder: index,
      })),
    );

    return { id: existing.id, transferGroupId: null };
  });
}

export async function deleteTransaction(
  workspaceId: string,
  transactionId: string,
): Promise<{ deletedCount: number }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: transactions.id, transferGroupId: transactions.transferGroupId })
      .from(transactions)
      .where(and(eq(transactions.id, transactionId), eq(transactions.workspaceId, workspaceId)))
      .limit(1);

    if (!existing) {
      throw new LedgerError('Transaction not found', 404);
    }

    if (existing.transferGroupId) {
      const deleted = await tx
        .delete(transactions)
        .where(
          and(
            eq(transactions.workspaceId, workspaceId),
            eq(transactions.transferGroupId, existing.transferGroupId),
          ),
        )
        .returning({ id: transactions.id });
      return { deletedCount: deleted.length };
    }

    await tx
      .delete(transactions)
      .where(and(eq(transactions.id, existing.id), eq(transactions.workspaceId, workspaceId)));
    return { deletedCount: 1 };
  });
}

async function upsertPayee(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  workspaceId: string,
  rawName: string | null,
  defaultCategoryId: string | null,
): Promise<string | null> {
  if (!rawName) return null;
  const trimmed = rawName.trim().replace(/\s+/g, ' ');
  if (!trimmed) return null;
  const normalized = normalizeName(trimmed);
  const now = new Date();

  const [existing] = (await tx
    .select()
    .from(payees)
    .where(and(eq(payees.workspaceId, workspaceId), eq(payees.normalizedName, normalized)))
    .limit(1)) as Array<{ id: string; defaultCategoryId: string | null }>;

  if (existing) {
    if (defaultCategoryId && existing.defaultCategoryId !== defaultCategoryId) {
      await tx
        .update(payees)
        .set({ defaultCategoryId, updatedAt: now })
        .where(eq(payees.id, existing.id));
    }
    return existing.id;
  }

  const [created] = (await tx
    .insert(payees)
    .values({
      workspaceId,
      name: trimmed,
      normalizedName: normalized,
      defaultCategoryId,
    })
    .returning({ id: payees.id })) as Array<{ id: string }>;

  return created.id;
}
