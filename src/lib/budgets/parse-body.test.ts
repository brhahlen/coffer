import { describe, expect, it } from 'vitest';
import {
  parseCreateGoalBody,
  parsePatchBudgetBody,
  parsePatchGoalBody,
  parseReleaseGoalBody,
  parseUpsertBudgetBody,
} from './parse-body';

const VALID_UUID = '11111111-1111-1111-1111-111111111111';
const VALID_UUID_2 = '22222222-2222-2222-2222-222222222222';

describe('budget & goal request body parsers', () => {
  it('parses valid upsert budget payloads in NL and EN formats and rejects invalid ones', () => {
    const ok = parseUpsertBudgetBody({
      categoryId: VALID_UUID,
      effectiveMonth: '2027-01',
      amount: '450,50',
      rollover: true,
    });
    expect(ok).toEqual({
      ok: true,
      data: {
        categoryId: VALID_UUID,
        effectiveMonth: '2027-01',
        amountCents: 45050,
        rollover: true,
      },
    });

    expect(
      parseUpsertBudgetBody({
        categoryId: VALID_UUID,
        effectiveMonth: '2027-13',
        amount: '100',
      }).ok,
    ).toBe(false);

    expect(
      parseUpsertBudgetBody({
        categoryId: VALID_UUID,
        effectiveMonth: '2027-01',
        amount: '-10',
      }).ok,
    ).toBe(false);
  });

  it('validates patch budget body', () => {
    expect(parsePatchBudgetBody({ rollover: false })).toEqual({
      ok: true,
      data: { rollover: false },
    });
    expect(parsePatchBudgetBody({}).ok).toBe(false);
  });

  it('enforces linked vs virtual goal invariants on create', () => {
    expect(
      parseCreateGoalBody({
        name: 'Emergency Fund',
        mode: 'linked',
        targetAmount: '5000.00',
      }).ok,
    ).toBe(false);

    const linkedOk = parseCreateGoalBody({
      name: 'Emergency Fund',
      mode: 'linked',
      accountId: VALID_UUID,
      targetAmount: '5000.00',
      earmarked: '999.00', // ignored for linked
    });
    expect(linkedOk).toEqual({
      ok: true,
      data: {
        name: 'Emergency Fund',
        mode: 'linked',
        accountId: VALID_UUID,
        recurringRuleId: null,
        targetAmountCents: 500000,
        earmarkedCents: 0,
        monthlyContributionCents: null,
        targetDate: null,
        notes: null,
      },
    });

    const virtualOk = parseCreateGoalBody({
      name: 'Annual Software Plan',
      mode: 'virtual',
      accountId: VALID_UUID,
      recurringRuleId: VALID_UUID_2,
      targetAmount: '219,99',
      earmarked: '18,33',
      monthlyContribution: '18,33',
      targetDate: '2028-01-02',
    });
    expect(virtualOk).toEqual({
      ok: true,
      data: {
        name: 'Annual Software Plan',
        mode: 'virtual',
        accountId: VALID_UUID,
        recurringRuleId: VALID_UUID_2,
        targetAmountCents: 21999,
        earmarkedCents: 1833,
        monthlyContributionCents: 1833,
        targetDate: '2028-01-02',
        notes: null,
      },
    });
  });

  it('parses goal patch deltas and partial release payloads', () => {
    const delta = parsePatchGoalBody({ earmarkDelta: '75,00' });
    expect(delta).toEqual({ ok: true, data: { earmarkDeltaCents: 7500 } });

    const release = parseReleaseGoalBody({
      amount: '382,50',
      transferToAccountId: VALID_UUID_2,
      date: '2027-06-15',
    });
    expect(release).toEqual({
      ok: true,
      data: {
        amountCents: 38250,
        transferToAccountId: VALID_UUID_2,
        date: '2027-06-15',
        memo: null,
      },
    });

    expect(parseReleaseGoalBody({ amount: '0' }).ok).toBe(false);
  });
});
