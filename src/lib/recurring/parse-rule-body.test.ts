import { describe, expect, it } from 'vitest';
import { parseRecurringRuleBody } from './parse-rule-body';

const ACCOUNT_A = '11111111-1111-1111-1111-111111111111';
const ACCOUNT_B = '22222222-2222-2222-2222-222222222222';
const CAT_A = '33333333-3333-3333-3333-333333333333';

describe('parseRecurringRuleBody', () => {
  it('parses a valid subscription rule with Dutch comma decimals and https URL', () => {
    const res = parseRecurringRuleBody({
      name: 'Cloud Storage',
      kind: 'expense',
      accountId: ACCOUNT_A,
      amount: '12,99',
      payeeName: 'CloudCo',
      categoryId: CAT_A,
      frequency: 'monthly',
      interval: 1,
      startDate: '2027-01-15',
      nextDueDate: '2027-01-15',
      autoPost: true,
      subscription: {
        providerUrl: 'https://example.com/billing',
        reminderDaysBefore: 5,
        autoRenew: true,
        notes: 'Family plan',
      },
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.amountCents).toBe(1299);
      expect(res.data.autoPost).toBe(true);
      expect(res.data.subscription?.providerUrl).toBe('https://example.com/billing');
      expect(res.data.subscription?.reminderDaysBefore).toBe(5);
    }
  });

  it('rejects javascript: provider URLs and transfers marked as subscriptions', () => {
    const xss = parseRecurringRuleBody({
      name: 'Bad Sub',
      kind: 'expense',
      accountId: ACCOUNT_A,
      amount: '9.99',
      frequency: 'monthly',
      startDate: '2027-01-01',
      subscription: { providerUrl: 'javascript:alert(1)' },
    });
    expect(xss.ok).toBe(false);

    const transferSub = parseRecurringRuleBody({
      name: 'Savings Auto',
      kind: 'transfer',
      accountId: ACCOUNT_A,
      toAccountId: ACCOUNT_B,
      amount: '100.00',
      frequency: 'monthly',
      startDate: '2027-01-01',
      subscription: { autoRenew: true },
    });
    expect(transferSub.ok).toBe(false);
  });

  it('rejects endDate earlier than startDate and invalid intervals', () => {
    const badRange = parseRecurringRuleBody({
      name: 'Lease',
      kind: 'expense',
      accountId: ACCOUNT_A,
      amount: '250.00',
      frequency: 'monthly',
      startDate: '2027-05-01',
      endDate: '2027-04-01',
    });
    expect(badRange.ok).toBe(false);

    const badInterval = parseRecurringRuleBody({
      name: 'Gym',
      kind: 'expense',
      accountId: ACCOUNT_A,
      amount: '30.00',
      frequency: 'monthly',
      interval: 0,
      startDate: '2027-01-01',
    });
    expect(badInterval.ok).toBe(false);
  });
});
