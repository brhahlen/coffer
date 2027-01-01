import { describe, expect, it } from 'vitest';
import {
  addMonthsClamped,
  computeProjectedBalances,
  daysUntilIsoDate,
  expandRuleOccurrences,
  normalizeSubscriptionCents,
  stepOccurrenceDate,
} from './engine';

describe('recurrence date stepping and expansion', () => {
  it('clamps month-end anchor dates without drifting across February and leap years', () => {
    expect(addMonthsClamped('2027-01-31', 1, 31)).toBe('2027-02-28');
    expect(addMonthsClamped('2027-02-28', 1, 31)).toBe('2027-03-31');
    expect(addMonthsClamped('2027-03-31', 1, 31)).toBe('2027-04-30');
    // Leap year 2028
    expect(addMonthsClamped('2028-01-31', 1, 31)).toBe('2028-02-29');
    expect(addMonthsClamped('2028-02-29', 1, 31)).toBe('2028-03-31');
  });

  it('steps weekly, biweekly, monthly, quarterly, and yearly frequencies with intervals', () => {
    expect(stepOccurrenceDate('2027-01-01', 'weekly', 1, 1)).toBe('2027-01-08');
    expect(stepOccurrenceDate('2027-01-01', 'weekly', 2, 1)).toBe('2027-01-15');
    expect(stepOccurrenceDate('2027-01-01', 'biweekly', 1, 1)).toBe('2027-01-15');
    expect(stepOccurrenceDate('2027-01-15', 'monthly', 2, 15)).toBe('2027-03-15');
    expect(stepOccurrenceDate('2027-01-31', 'quarterly', 1, 31)).toBe('2027-04-30');
    expect(stepOccurrenceDate('2028-02-29', 'yearly', 1, 29)).toBe('2029-02-28');
  });

  it('expands active rules respecting rangeStart, rangeEnd, endDate, and skips paused/cancelled', () => {
    const monthly = expandRuleOccurrences(
      {
        frequency: 'monthly',
        interval: 1,
        startDate: '2027-01-31',
        nextDueDate: '2027-01-31',
        endDate: '2027-04-30',
        status: 'active',
      },
      '2027-02-01',
      '2027-06-01',
    );
    expect(monthly).toEqual(['2027-02-28', '2027-03-31', '2027-04-30']);

    const paused = expandRuleOccurrences(
      {
        frequency: 'monthly',
        interval: 1,
        startDate: '2027-01-01',
        nextDueDate: '2027-01-01',
        endDate: null,
        status: 'paused',
      },
      '2027-01-01',
      '2027-03-01',
    );
    expect(paused).toEqual([]);
  });

  it('computes exact UTC day differences', () => {
    expect(daysUntilIsoDate('2027-01-01', '2027-01-01')).toBe(0);
    expect(daysUntilIsoDate('2027-01-01', '2027-01-08')).toBe(7);
    expect(daysUntilIsoDate('2027-01-10', '2027-01-05')).toBe(-5);
  });
});

describe('subscription cost normalization in integer minor units', () => {
  it('normalizes monthly, yearly, quarterly, weekly, and biweekly amounts exactly', () => {
    expect(normalizeSubscriptionCents(999, 'monthly', 1)).toEqual({
      monthlyCents: 999,
      yearlyCents: 11988,
    });
    expect(normalizeSubscriptionCents(12000, 'yearly', 1)).toEqual({
      monthlyCents: 1000,
      yearlyCents: 12000,
    });
    expect(normalizeSubscriptionCents(3000, 'quarterly', 1)).toEqual({
      monthlyCents: 1000,
      yearlyCents: 12000,
    });
    expect(normalizeSubscriptionCents(1000, 'weekly', 1)).toEqual({
      monthlyCents: 4333,
      yearlyCents: 52000,
    });
    expect(normalizeSubscriptionCents(1000, 'biweekly', 1)).toEqual({
      monthlyCents: 2167,
      yearlyCents: 26000,
    });
    // Every 2 months (€20) -> €10/mo, €120/yr
    expect(normalizeSubscriptionCents(2000, 'monthly', 2)).toEqual({
      monthlyCents: 1000,
      yearlyCents: 12000,
    });
  });
});

describe('projected balances with transfer netting and warnings', () => {
  const accounts = [
    { id: 'checking', name: 'Checking', currency: 'EUR', currentBalanceCents: 50000 }, // €500
    { id: 'savings', name: 'Savings', currency: 'EUR', currentBalanceCents: 100000 }, // €1000
  ];

  it('nets internal transfers to 0 on total book while warning on source account overdraft', () => {
    const result = computeProjectedBalances({
      accounts,
      rules: [
        {
          id: 'r-transfer',
          kind: 'transfer',
          accountId: 'checking',
          transferAccountId: 'savings',
          amountCents: 60000, // €600 transfer -> Checking dips to -€100
          frequency: 'monthly',
          interval: 1,
          startDate: '2027-01-10',
          nextDueDate: '2027-01-10',
          endDate: null,
          status: 'active',
        },
      ],
      today: '2027-01-01',
      horizonDays: 30,
      workspaceCurrency: 'EUR',
      lowBalanceThresholdCents: 20000,
    });

    // Total book stays €1,500
    expect(result.currentBalanceCents).toBe(150000);
    expect(result.scheduledNetCents).toBe(0);
    expect(result.projectedEndCents).toBe(150000);
    expect(result.status).toBe('ok');

    // Individual checking account flags negative on 2027-01-10
    const checking = result.perAccount.find((a) => a.accountId === 'checking')!;
    expect(checking.projectedEndCents).toBe(-10000);
    expect(checking.lowestBalanceCents).toBe(-10000);
    expect(checking.lowestBalanceDate).toBe('2027-01-10');
    expect(checking.status).toBe('negative');

    const savings = result.perAccount.find((a) => a.accountId === 'savings')!;
    expect(savings.projectedEndCents).toBe(160000);
    expect(savings.status).toBe('ok');
  });

  it('buckets overdue active bills onto day 0 and flags low balance threshold', () => {
    const result = computeProjectedBalances({
      accounts: [accounts[0]],
      rules: [
        {
          id: 'r-overdue',
          kind: 'expense',
          accountId: 'checking',
          transferAccountId: null,
          amountCents: 35000, // €350 overdue -> drops €500 to €150 (below €200 threshold)
          frequency: 'monthly',
          interval: 1,
          startDate: '2026-12-28',
          nextDueDate: '2026-12-28',
          endDate: '2027-01-15',
          status: 'active',
        },
      ],
      today: '2027-01-01',
      horizonDays: 30,
      workspaceCurrency: 'EUR',
      accountId: 'checking',
      lowBalanceThresholdCents: 20000,
    });

    expect(result.overdueRuleCount).toBe(1);
    expect(result.points[0]).toEqual({
      date: '2027-01-01',
      balanceCents: 15000,
      deltaCents: -35000,
    });
    expect(result.lowestBalanceCents).toBe(15000);
    expect(result.status).toBe('low');
  });
});
