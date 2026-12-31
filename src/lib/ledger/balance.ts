import { assertMinorUnits } from '@/lib/money';

export interface SplitAmountInput {
  categoryId: string | null;
  amountCents: number;
  memo?: string | null;
}

export interface RunningBalanceEntry {
  id: string;
  date: string;
  createdAt: Date | string;
  amountCents: number;
}

export function computeAccountBalance(
  openingBalanceCents: number,
  transactionAmountsCents: ReadonlyArray<number>,
): number {
  let total = BigInt(assertMinorUnits(openingBalanceCents));
  for (const amount of transactionAmountsCents) {
    total += BigInt(assertMinorUnits(amount));
  }
  return toSafeMinorUnits(total);
}

/**
 * Computes deterministic per-transaction running balances in integer minor units,
 * sorting chronologically by (date ASC, createdAt ASC, id ASC).
 */
export function computeRunningBalances(
  openingBalanceCents: number,
  entries: ReadonlyArray<RunningBalanceEntry>,
): Map<string, number> {
  const sorted = [...entries].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    const aTime = typeof a.createdAt === 'string' ? Date.parse(a.createdAt) : a.createdAt.getTime();
    const bTime = typeof b.createdAt === 'string' ? Date.parse(b.createdAt) : b.createdAt.getTime();
    if (aTime !== bTime) return aTime - bTime;
    return a.id.localeCompare(b.id);
  });

  const result = new Map<string, number>();
  let running = BigInt(assertMinorUnits(openingBalanceCents));

  for (const entry of sorted) {
    running += BigInt(assertMinorUnits(entry.amountCents));
    result.set(entry.id, toSafeMinorUnits(running));
  }

  return result;
}

/**
 * Enforces the Phase 1 split invariant: at least one split row, every split is a
 * non-zero safe integer in minor units, and exact integer sum equals transaction total.
 */
export function validateSplits(
  totalCents: number,
  splits: ReadonlyArray<SplitAmountInput>,
): { ok: true } | { ok: false; error: string } {
  if (!Number.isSafeInteger(totalCents) || totalCents === 0) {
    return { ok: false, error: 'Transaction amount must be a non-zero integer in minor units' };
  }
  if (splits.length === 0) {
    return { ok: false, error: 'Transaction must have at least one split row' };
  }

  let sum = 0n;
  for (const split of splits) {
    if (!Number.isSafeInteger(split.amountCents) || split.amountCents === 0) {
      return { ok: false, error: 'Each split amount must be a non-zero integer in minor units' };
    }
    sum += BigInt(split.amountCents);
  }

  if (sum !== BigInt(totalCents)) {
    return { ok: false, error: 'Split amounts must sum exactly to the transaction total' };
  }

  return { ok: true };
}

function toSafeMinorUnits(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError(`Balance exceeds safe integer minor units: ${value}`);
  }
  return Number(value);
}
