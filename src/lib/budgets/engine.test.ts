import { describe, expect, it } from 'vitest';
import {
  addMonthsYm,
  computeAccountGoalAllocations,
  computeMonthlyBudgets,
  computeSafeToSpend,
  computeSavingsGoalProgress,
  computeScheduledMonthlyInflowsByAccount,
  currentYearMonth,
  isYearMonth,
  monthDateRange,
  resolveGoalWithLinkedRule,
  type BudgetCategoryInput,
  type BudgetRuleInput,
  type SafeToSpendAccountInput,
  type SafeToSpendRuleInput,
} from './engine';

const CAT_FOOD: BudgetCategoryInput = {
  id: 'cat-food',
  parentId: null,
  name: 'Food & Dining',
  presetKey: 'expense_food',
  kind: 'expense',
  sortOrder: 10,
  isArchived: false,
};

const CAT_GROCERIES: BudgetCategoryInput = {
  id: 'cat-groceries',
  parentId: 'cat-food',
  name: 'Groceries',
  presetKey: 'expense_food_groceries',
  kind: 'expense',
  sortOrder: 10,
  isArchived: false,
};

const CAT_DINING: BudgetCategoryInput = {
  id: 'cat-dining',
  parentId: 'cat-food',
  name: 'Dining Out',
  presetKey: 'expense_food_dining',
  kind: 'expense',
  sortOrder: 20,
  isArchived: false,
};

const CAT_HOUSING: BudgetCategoryInput = {
  id: 'cat-housing',
  parentId: null,
  name: 'Housing',
  presetKey: 'expense_housing',
  kind: 'expense',
  sortOrder: 0,
  isArchived: false,
};

const CAT_RENT: BudgetCategoryInput = {
  id: 'cat-rent',
  parentId: 'cat-housing',
  name: 'Rent',
  presetKey: 'expense_housing_rent',
  kind: 'expense',
  sortOrder: 10,
  isArchived: false,
};

const CAT_SALARY: BudgetCategoryInput = {
  id: 'cat-salary',
  parentId: null,
  name: 'Salary',
  presetKey: 'income_salary',
  kind: 'income',
  sortOrder: 0,
  isArchived: false,
};

const ALL_CATS = [CAT_HOUSING, CAT_RENT, CAT_FOOD, CAT_GROCERIES, CAT_DINING, CAT_SALARY];

describe('year-month utilities', () => {
  it('validates, steps, and computes month date ranges including leap years', () => {
    expect(isYearMonth('2027-01')).toBe(true);
    expect(isYearMonth('2027-13')).toBe(false);
    expect(isYearMonth('2027-00')).toBe(false);
    expect(currentYearMonth('2027-05-19')).toBe('2027-05');
    expect(addMonthsYm('2027-01', -1)).toBe('2026-12');
    expect(addMonthsYm('2027-12', 1)).toBe('2028-01');
    expect(monthDateRange('2028-02')).toEqual({ start: '2028-02-01', end: '2028-02-29' });
    expect(monthDateRange('2027-02')).toEqual({ start: '2027-02-01', end: '2027-02-28' });
  });
});

describe('computeMonthlyBudgets', () => {
  it('rolls up child category spend into a parent category budget and handles refunds', () => {
    const budgetRows: BudgetRuleInput[] = [
      { id: 'b-1', categoryId: 'cat-food', effectiveMonth: '2027-01', amountCents: 50000, rollover: false },
    ];
    const snapshot = computeMonthlyBudgets({
      targetMonth: '2027-01',
      categories: ALL_CATS,
      budgetRows,
      monthlySplits: [
        { categoryId: 'cat-groceries', yearMonth: '2027-01', netAmountCents: -25000 },
        { categoryId: 'cat-dining', yearMonth: '2027-01', netAmountCents: -10000 },
        // Refund reduces spend
        { categoryId: 'cat-groceries', yearMonth: '2027-01', netAmountCents: 2500 },
      ],
    });

    expect(snapshot.items).toHaveLength(1);
    const food = snapshot.items[0];
    expect(food.spentCents).toBe(32500);
    expect(food.remainingCents).toBe(17500);
    expect(food.percentUsed).toBe(65);
    expect(food.status).toBe('ok');
    expect(snapshot.totalBudgetedCents).toBe(50000);
    expect(snapshot.totalSpentCents).toBe(32500);
  });

  it('deduplicates totals when both parent and child categories are budgeted', () => {
    const snapshot = computeMonthlyBudgets({
      targetMonth: '2027-01',
      categories: ALL_CATS,
      budgetRows: [
        { id: 'b-food', categoryId: 'cat-food', effectiveMonth: '2027-01', amountCents: 60000, rollover: false },
        { id: 'b-groc', categoryId: 'cat-groceries', effectiveMonth: '2027-01', amountCents: 40000, rollover: false },
      ],
      monthlySplits: [
        { categoryId: 'cat-groceries', yearMonth: '2027-01', netAmountCents: -30000 },
        { categoryId: 'cat-dining', yearMonth: '2027-01', netAmountCents: -10000 },
      ],
    });

    expect(snapshot.items).toHaveLength(2);
    const parent = snapshot.items.find((i) => i.categoryId === 'cat-food')!;
    const child = snapshot.items.find((i) => i.categoryId === 'cat-groceries')!;
    expect(parent.coveredByParentBudget).toBe(false);
    expect(child.coveredByParentBudget).toBe(true);
    expect(parent.spentCents).toBe(40000);
    expect(child.spentCents).toBe(30000);
    // Totals must NOT double-count Groceries
    expect(snapshot.totalBudgetedCents).toBe(60000);
    expect(snapshot.totalSpentCents).toBe(40000);
    expect(snapshot.totalRemainingCents).toBe(20000);
  });

  it('carries positive and negative rollover forward across months and respects effective-month overrides', () => {
    const budgetRows: BudgetRuleInput[] = [
      { id: 'b-jan', categoryId: 'cat-groceries', effectiveMonth: '2027-01', amountCents: 30000, rollover: true },
      // Increase budget in March while keeping Jan/Feb intact
      { id: 'b-mar', categoryId: 'cat-groceries', effectiveMonth: '2027-03', amountCents: 35000, rollover: true },
    ];
    const splits = [
      // Jan: spend €200 -> +€100 rolls into Feb
      { categoryId: 'cat-groceries', yearMonth: '2027-01', netAmountCents: -20000 },
      // Feb: €300 + €100 = €400 available, spend €450 -> -€50 rolls into Mar
      { categoryId: 'cat-groceries', yearMonth: '2027-02', netAmountCents: -45000 },
      // Mar: €350 - €50 = €300 available, spend €100 -> €200 remaining
      { categoryId: 'cat-groceries', yearMonth: '2027-03', netAmountCents: -10000 },
    ];

    const jan = computeMonthlyBudgets({ targetMonth: '2027-01', categories: ALL_CATS, budgetRows, monthlySplits: splits });
    expect(jan.items[0].budgetedCents).toBe(30000);
    expect(jan.items[0].rolloverInCents).toBe(0);
    expect(jan.items[0].remainingCents).toBe(10000);

    const feb = computeMonthlyBudgets({ targetMonth: '2027-02', categories: ALL_CATS, budgetRows, monthlySplits: splits });
    expect(feb.items[0].isInherited).toBe(true);
    expect(feb.items[0].rolloverInCents).toBe(10000);
    expect(feb.items[0].availableCents).toBe(40000);
    expect(feb.items[0].remainingCents).toBe(-5000);
    expect(feb.items[0].status).toBe('over');
    expect(feb.overBudgetCount).toBe(1);

    const mar = computeMonthlyBudgets({ targetMonth: '2027-03', categories: ALL_CATS, budgetRows, monthlySplits: splits });
    expect(mar.items[0].isInherited).toBe(false);
    expect(mar.items[0].budgetedCents).toBe(35000);
    expect(mar.items[0].rolloverInCents).toBe(-5000);
    expect(mar.items[0].availableCents).toBe(30000);
    expect(mar.items[0].remainingCents).toBe(20000);
  });

  it('resets rollover to 0 when rollover is disabled and classifies 79% ok / 80% warning / >100% over', () => {
    const budgetRows: BudgetRuleInput[] = [
      { id: 'b-1', categoryId: 'cat-groceries', effectiveMonth: '2027-01', amountCents: 10000, rollover: false },
    ];
    const okSnap = computeMonthlyBudgets({
      targetMonth: '2027-02',
      categories: ALL_CATS,
      budgetRows,
      monthlySplits: [
        { categoryId: 'cat-groceries', yearMonth: '2027-01', netAmountCents: -2000 },
        { categoryId: 'cat-groceries', yearMonth: '2027-02', netAmountCents: -7999 },
      ],
    });
    expect(okSnap.items[0].rolloverInCents).toBe(0);
    expect(okSnap.items[0].status).toBe('ok');

    const warnSnap = computeMonthlyBudgets({
      targetMonth: '2027-02',
      categories: ALL_CATS,
      budgetRows,
      monthlySplits: [{ categoryId: 'cat-groceries', yearMonth: '2027-02', netAmountCents: -8000 }],
    });
    expect(warnSnap.items[0].status).toBe('warning');

    const overSnap = computeMonthlyBudgets({
      targetMonth: '2027-02',
      categories: ALL_CATS,
      budgetRows,
      monthlySplits: [{ categoryId: 'cat-groceries', yearMonth: '2027-02', netAmountCents: -10001 }],
    });
    expect(overSnap.items[0].status).toBe('over');
  });

  it('hides budgets explicitly zeroed in an earlier month once rollover is exhausted', () => {
    const budgetRows: BudgetRuleInput[] = [
      { id: 'b-jan', categoryId: 'cat-dining', effectiveMonth: '2027-01', amountCents: 10000, rollover: false },
      { id: 'b-feb', categoryId: 'cat-dining', effectiveMonth: '2027-02', amountCents: 0, rollover: false },
    ];
    const feb = computeMonthlyBudgets({ targetMonth: '2027-02', categories: ALL_CATS, budgetRows, monthlySplits: [] });
    expect(feb.items).toHaveLength(1);
    const mar = computeMonthlyBudgets({ targetMonth: '2027-03', categories: ALL_CATS, budgetRows, monthlySplits: [] });
    expect(mar.items).toHaveLength(0);
  });
});

describe('computeSavingsGoalProgress & account allocations', () => {
  it('computes ceiling monthly-needed pace and ETA accurately for sinking funds', () => {
    // Annual subscription sinking fund: €219.99 target, €0 earmarked, 12 months remaining -> ceil(21999/12) = 1834 cents
    const progress = computeSavingsGoalProgress({
      goal: {
        mode: 'virtual',
        targetAmountCents: 21999,
        earmarkedCents: 0,
        monthlyContributionCents: 1834,
        targetDate: '2028-01-02',
      },
      today: '2027-01-02',
      accountBalanceCents: 100000,
    });
    expect(progress.currentCents).toBe(0);
    expect(progress.remainingCents).toBe(21999);
    expect(progress.monthsRemaining).toBe(12);
    expect(progress.monthlyNeededCents).toBe(1834);
    expect(progress.etaMonths).toBe(12);
    expect(progress.etaDate).toBe('2028-01-02');
    expect(progress.onTrack).toBe(true);
    expect(progress.isPastDue).toBe(false);
  });

  it('uses live account balance and scheduled recurring transfers for linked goals', () => {
    const inflows = computeScheduledMonthlyInflowsByAccount([
      {
        kind: 'transfer',
        accountId: 'acc-check',
        transferAccountId: 'acc-sav',
        amountCents: 25000,
        frequency: 'monthly',
        interval: 1,
        status: 'active',
      },
    ]);
    expect(inflows.get('acc-sav')).toBe(25000);

    const progress = computeSavingsGoalProgress({
      goal: {
        mode: 'linked',
        targetAmountCents: 200000,
        earmarkedCents: 0,
        monthlyContributionCents: null,
        targetDate: '2027-07-02', // 6 months away
      },
      today: '2027-01-02',
      accountBalanceCents: 50000, // €1,500 remaining -> needs €250/mo
      scheduledMonthlyTransferCents: inflows.get('acc-sav') ?? 0,
    });
    expect(progress.currentCents).toBe(50000);
    expect(progress.percentComplete).toBe(25);
    expect(progress.monthlyNeededCents).toBe(25000);
    expect(progress.effectiveMonthlyPaceCents).toBe(25000);
    expect(progress.etaMonths).toBe(6);
    expect(progress.onTrack).toBe(true);
  });

  it('handles over-target rolling pots and past-due target dates cleanly', () => {
    const overTarget = computeSavingsGoalProgress({
      goal: {
        mode: 'virtual',
        targetAmountCents: 45000,
        earmarkedCents: 51750,
        monthlyContributionCents: 7500,
        targetDate: '2027-06-01',
      },
      today: '2027-01-02',
      accountBalanceCents: 100000,
    });
    expect(overTarget.isReached).toBe(true);
    expect(overTarget.remainingCents).toBe(0);
    expect(overTarget.overTargetCents).toBe(6750);
    expect(overTarget.onTrack).toBe(true);

    const pastDue = computeSavingsGoalProgress({
      goal: {
        mode: 'virtual',
        targetAmountCents: 10000,
        earmarkedCents: 4000,
        monthlyContributionCents: 2000,
        targetDate: '2026-12-31',
      },
      today: '2027-01-02',
      accountBalanceCents: null,
    });
    expect(pastDue.isPastDue).toBe(true);
    expect(pastDue.monthlyNeededCents).toBe(6000);
    expect(pastDue.onTrack).toBe(false);
  });

  it('computes per-account earmarked totals and free balance across multiple virtual goals', () => {
    const map = computeAccountGoalAllocations(
      [
        { id: 'acc-sav', currentBalanceCents: 131175 },
        { id: 'acc-check', currentBalanceCents: 200000 },
      ],
      [
        { mode: 'virtual', accountId: 'acc-sav', earmarkedCents: 1833, isArchived: false },
        { mode: 'virtual', accountId: 'acc-sav', earmarkedCents: 29342, isArchived: false },
        { mode: 'virtual', accountId: 'acc-sav', earmarkedCents: 5000, isArchived: true }, // archived ignored
        { mode: 'linked', accountId: 'acc-sav', earmarkedCents: 99999, isArchived: false }, // linked ignored
      ],
    );
    const sav = map.get('acc-sav')!;
    expect(sav.earmarkedGoalsCents).toBe(31175);
    expect(sav.freeBalanceCents).toBe(100000);
    expect(sav.activeVirtualGoalCount).toBe(2);
    expect(map.get('acc-check')!.earmarkedGoalsCents).toBe(0);
    expect(map.get('acc-check')!.freeBalanceCents).toBe(200000);
  });

  it('live-syncs target amount, due date, and fallback monthly pace from an active linked subscription and falls back when cancelled', () => {
    const active = resolveGoalWithLinkedRule(
      { targetAmountCents: 21999, targetDate: '2027-06-01', monthlyContributionCents: null },
      {
        id: 'rule-1',
        name: 'Annual Plan',
        amountCents: 23999, // price increased on subscription
        normalizedMonthlyCents: 2000,
        nextDueDate: '2028-01-15', // advanced after renewal
        status: 'active',
      },
    );
    expect(active).toEqual({
      targetAmountCents: 23999,
      targetDate: '2028-01-15',
      monthlyContributionCents: 2000,
      isSyncedToRule: true,
    });

    const cancelled = resolveGoalWithLinkedRule(
      { targetAmountCents: 21999, targetDate: '2027-06-01', monthlyContributionCents: 1833 },
      {
        id: 'rule-1',
        name: 'Annual Plan',
        amountCents: 23999,
        normalizedMonthlyCents: 2000,
        nextDueDate: '2028-01-15',
        status: 'cancelled',
      },
    );
    expect(cancelled).toEqual({
      targetAmountCents: 21999,
      targetDate: '2027-06-01',
      monthlyContributionCents: 1833,
      isSyncedToRule: false,
    });
  });
});

describe('computeSafeToSpend', () => {
  const baseAccounts: SafeToSpendAccountInput[] = [
    { id: 'acc-check', type: 'checking', currency: 'EUR', currentBalanceCents: 250000, isArchived: false },
    { id: 'acc-cash', type: 'cash', currency: 'EUR', currentBalanceCents: 10000, isArchived: false },
    { id: 'acc-cc', type: 'credit_card', currency: 'EUR', currentBalanceCents: -10000, isArchived: false },
    // Savings excluded from liquid balance
    { id: 'acc-sav', type: 'savings', currency: 'EUR', currentBalanceCents: 500000, isArchived: false },
  ];

  it('never double-counts budgeted scheduled bills or savings-account goals', () => {
    const rentRule: SafeToSpendRuleInput = {
      id: 'rule-rent',
      kind: 'expense',
      accountId: 'acc-check',
      transferAccountId: null,
      amountCents: 100000,
      frequency: 'monthly',
      interval: 1,
      startDate: '2027-01-25',
      nextDueDate: '2027-01-25',
      endDate: null,
      status: 'active',
      splits: [{ categoryId: 'cat-rent', amountCents: -100000 }],
    };

    const budgetSnapshot = computeMonthlyBudgets({
      targetMonth: '2027-01',
      categories: ALL_CATS,
      budgetRows: [
        // Parent Housing = €1,200 covers Rent (€1,000 scheduled) + €200 extra unspent
        { id: 'b-housing', categoryId: 'cat-housing', effectiveMonth: '2027-01', amountCents: 120000, rollover: false },
        // Groceries = €500, €200 spent -> €300 unspent
        { id: 'b-groc', categoryId: 'cat-groceries', effectiveMonth: '2027-01', amountCents: 50000, rollover: false },
      ],
      monthlySplits: [
        { categoryId: 'cat-groceries', yearMonth: '2027-01', netAmountCents: -20000 },
      ],
    });

    const result = computeSafeToSpend({
      today: '2027-01-10',
      workspaceCurrency: 'EUR',
      lowBalanceThresholdCents: 20000,
      accounts: baseAccounts,
      categories: ALL_CATS,
      rules: [rentRule],
      budgetSnapshot,
      goals: [
        // Linked savings goal -> already outside liquid cash -> NOT subtracted
        { mode: 'linked', accountId: 'acc-sav', earmarkedCents: 0, isArchived: false },
        // Virtual sinking fund inside Savings -> NOT subtracted from liquid checking
        { mode: 'virtual', accountId: 'acc-sav', earmarkedCents: 45000, isArchived: false },
        // Virtual goal earmarked against Checking -> subtracted (€200)
        { mode: 'virtual', accountId: 'acc-check', earmarkedCents: 20000, isArchived: false },
      ],
    });

    // Liquid = 2500 + 100 - 100 = €2,500
    expect(result.liquidBalanceCents).toBe(250000);
    // Upcoming unpaid bills = €1,000 (Rent)
    expect(result.upcomingBillsCents).toBe(100000);
    // Unspent budgets net of scheduled = (€1,200 - €1,000) + €300 = €500 (NOT €1,500!)
    expect(result.unspentBudgetsCents).toBe(50000);
    // Earmarked liquid goals = €200
    expect(result.earmarkedGoalsCents).toBe(20000);
    // Safe to Spend = 2500 - 1000 - 500 - 200 = €800
    expect(result.safeToSpendCents).toBe(80000);
    expect(result.status).toBe('ok');

    // Now simulate paying Rent (€1,000): checking drops €1,000, rule advances to Feb, Housing spend = €1,000
    const afterPaidBudget = computeMonthlyBudgets({
      targetMonth: '2027-01',
      categories: ALL_CATS,
      budgetRows: [
        { id: 'b-housing', categoryId: 'cat-housing', effectiveMonth: '2027-01', amountCents: 120000, rollover: false },
        { id: 'b-groc', categoryId: 'cat-groceries', effectiveMonth: '2027-01', amountCents: 50000, rollover: false },
      ],
      monthlySplits: [
        { categoryId: 'cat-groceries', yearMonth: '2027-01', netAmountCents: -20000 },
        { categoryId: 'cat-rent', yearMonth: '2027-01', netAmountCents: -100000 },
      ],
    });

    const afterPaid = computeSafeToSpend({
      today: '2027-01-25',
      workspaceCurrency: 'EUR',
      lowBalanceThresholdCents: 20000,
      accounts: baseAccounts.map((a) =>
        a.id === 'acc-check' ? { ...a, currentBalanceCents: a.currentBalanceCents - 100000 } : a,
      ),
      categories: ALL_CATS,
      rules: [{ ...rentRule, nextDueDate: '2027-02-25' }],
      budgetSnapshot: afterPaidBudget,
      goals: [
        { mode: 'linked', accountId: 'acc-sav', earmarkedCents: 0, isArchived: false },
        { mode: 'virtual', accountId: 'acc-sav', earmarkedCents: 45000, isArchived: false },
        { mode: 'virtual', accountId: 'acc-check', earmarkedCents: 20000, isArchived: false },
      ],
    });

    // Safe to Spend stays identically €800 before and after paying the budgeted bill!
    expect(afterPaid.safeToSpendCents).toBe(80000);
  });

  it('counts scheduled transfers leaving liquid accounts and flags low/negative status', () => {
    const emptyBudgets = computeMonthlyBudgets({
      targetMonth: '2027-01',
      categories: ALL_CATS,
      budgetRows: [],
      monthlySplits: [],
    });

    const res = computeSafeToSpend({
      today: '2027-01-05',
      workspaceCurrency: 'EUR',
      lowBalanceThresholdCents: 20000,
      accounts: [
        { id: 'acc-check', type: 'checking', currency: 'EUR', currentBalanceCents: 40000, isArchived: false },
        { id: 'acc-sav', type: 'savings', currency: 'EUR', currentBalanceCents: 100000, isArchived: false },
      ],
      categories: ALL_CATS,
      rules: [
        {
          id: 'rule-sav-tx',
          kind: 'transfer',
          accountId: 'acc-check',
          transferAccountId: 'acc-sav',
          amountCents: 31175,
          frequency: 'monthly',
          interval: 1,
          startDate: '2027-01-15',
          nextDueDate: '2027-01-15',
          endDate: null,
          status: 'active',
          splits: [],
        },
      ],
      budgetSnapshot: emptyBudgets,
      goals: [],
    });

    expect(res.upcomingBillsCents).toBe(31175);
    expect(res.safeToSpendCents).toBe(8825);
    expect(res.status).toBe('low');
  });
});
