import { describe, expect, it } from 'vitest';
import { computeAccountBalance, computeRunningBalances, validateSplits } from './balance';

describe('balance & split calculations', () => {
  it('computes account balance in exact integer minor units', () => {
    expect(computeAccountBalance(100_000, [-4250, 250_000, -1299])).toBe(344_451);
    expect(computeAccountBalance(-5000, [-2500, 1000])).toBe(-6500);
  });

  it('computes deterministic running balances ordered by date, createdAt, id', () => {
    const map = computeRunningBalances(10_000, [
      { id: 'tx-3', date: '2026-01-05', createdAt: '2026-01-05T10:00:00Z', amountCents: -500 },
      { id: 'tx-2', date: '2026-01-02', createdAt: '2026-01-02T12:00:00Z', amountCents: -2500 },
      { id: 'tx-1', date: '2026-01-02', createdAt: '2026-01-02T09:00:00Z', amountCents: 5000 },
    ]);

    expect(map.get('tx-1')).toBe(15_000);
    expect(map.get('tx-2')).toBe(12_500);
    expect(map.get('tx-3')).toBe(12_000);
  });

  it('validates splits sum exactly to transaction total in integer minor units', () => {
    expect(
      validateSplits(-6000, [
        { categoryId: 'c1', amountCents: -4500 },
        { categoryId: 'c2', amountCents: -1500 },
      ]),
    ).toEqual({ ok: true });

    // Supports rebate / mixed-sign split rows when sum matches exact total
    expect(
      validateSplits(-3000, [
        { categoryId: 'c1', amountCents: -4000 },
        { categoryId: 'c2', amountCents: 1000 },
      ]),
    ).toEqual({ ok: true });

    expect(
      validateSplits(-6000, [
        { categoryId: 'c1', amountCents: -4500 },
        { categoryId: 'c2', amountCents: -1499 },
      ]).ok,
    ).toBe(false);

    expect(validateSplits(-6000, []).ok).toBe(false);
    expect(validateSplits(0, [{ categoryId: 'c1', amountCents: 0 }]).ok).toBe(false);
    expect(validateSplits(-100, [{ categoryId: 'c1', amountCents: -100.5 }]).ok).toBe(false);
  });
});
