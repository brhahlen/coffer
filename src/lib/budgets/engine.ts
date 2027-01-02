import type {
  AccountType,
  CategoryKind,
  RecurrenceFrequency,
  RecurringKind,
  RecurringStatus,
  SavingsGoalMode,
} from '@/db/schema';
import { assertMinorUnits } from '@/lib/money';
import {
  addMonthsClamped,
  daysInMonth,
  expandRuleOccurrences,
  normalizeSubscriptionCents,
  parseIsoDateParts,
  type BalanceWarningStatus,
} from '@/lib/recurring/engine';

const YEAR_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_ROLLOVER_MONTHS = 1200;
const MAX_ETA_MONTHS = 1200;

export const LIQUID_ACCOUNT_TYPES: ReadonlySet<AccountType> = new Set<AccountType>([
  'checking',
  'cash',
  'credit_card',
]);

export type BudgetStatus = 'ok' | 'warning' | 'over';

export interface BudgetCategoryInput {
  id: string;
  parentId: string | null;
  name: string;
  presetKey: string | null;
  kind: CategoryKind;
  sortOrder: number;
  isArchived: boolean;
}

export interface BudgetRuleInput {
  id: string;
  categoryId: string;
  effectiveMonth: string; // 'YYYY-MM'
  amountCents: number;
  rollover: boolean;
}

export interface MonthlyCategorySplitInput {
  categoryId: string;
  yearMonth: string; // 'YYYY-MM'
  netAmountCents: number; // raw sum of transaction_splits.amount_cents (expenses negative, refunds positive)
}

export interface BudgetMonthItem {
  id: string;
  categoryId: string;
  parentId: string | null;
  categoryName: string;
  categoryPresetKey: string | null;
  parentName: string | null;
  parentPresetKey: string | null;
  effectiveMonth: string;
  isInherited: boolean;
  rollover: boolean;
  budgetedCents: number;
  rolloverInCents: number;
  availableCents: number;
  spentCents: number;
  remainingCents: number;
  percentUsed: number;
  status: BudgetStatus;
  coveredByParentBudget: boolean;
}

export interface BudgetMonthSnapshot {
  month: string;
  items: BudgetMonthItem[];
  totalBudgetedCents: number;
  totalRolloverInCents: number;
  totalAvailableCents: number;
  totalSpentCents: number;
  totalRemainingCents: number;
  overBudgetCount: number;
}

export interface SavingsGoalInput {
  id: string;
  name: string;
  mode: SavingsGoalMode;
  accountId: string | null;
  targetAmountCents: number;
  earmarkedCents: number;
  monthlyContributionCents: number | null;
  targetDate: string | null;
  notes: string | null;
  isArchived: boolean;
  sortOrder: number;
}

export interface SavingsGoalProgress {
  currentCents: number;
  remainingCents: number;
  overTargetCents: number;
  isReached: boolean;
  percentComplete: number;
  monthsRemaining: number | null;
  isPastDue: boolean;
  monthlyNeededCents: number | null;
  effectiveMonthlyPaceCents: number | null;
  etaMonths: number | null;
  etaDate: string | null;
  onTrack: boolean | null;
}

export interface AccountGoalAllocation {
  accountId: string;
  earmarkedGoalsCents: number;
  freeBalanceCents: number;
  activeVirtualGoalCount: number;
}

export interface SafeToSpendAccountInput {
  id: string;
  type: AccountType;
  currency: string;
  currentBalanceCents: number;
  isArchived: boolean;
}

export interface SafeToSpendRuleInput {
  id: string;
  kind: RecurringKind;
  accountId: string;
  transferAccountId: string | null;
  amountCents: number;
  frequency: RecurrenceFrequency;
  interval: number;
  startDate: string;
  nextDueDate: string;
  endDate: string | null;
  status: RecurringStatus;
  splits: ReadonlyArray<{ categoryId: string | null; amountCents: number }>;
}

export interface SafeToSpendResult {
  month: string;
  currency: string;
  liquidBalanceCents: number;
  upcomingBillsCents: number;
  unspentBudgetsCents: number;
  earmarkedGoalsCents: number;
  safeToSpendCents: number;
  status: BalanceWarningStatus;
}

function toSafeNumber(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError(`Monetary calculation exceeds safe integer minor units: ${value}`);
  }
  return Number(value);
}

function ceilDivBigInt(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator - 1n) / denominator;
}

function roundPercentBigInt(part: bigint, whole: bigint): number {
  if (whole <= 0n) return part > 0n ? 100 : 0;
  if (part <= 0n) return 0;
  const rounded = (part * 100n + whole / 2n) / whole;
  return toSafeNumber(rounded);
}

export function isYearMonth(value: unknown): value is string {
  return typeof value === 'string' && YEAR_MONTH_RE.test(value);
}

export function parseYearMonth(ym: string): { year: number; month: number } {
  if (!isYearMonth(ym)) {
    throw new RangeError(`Invalid year-month: ${ym}`);
  }
  const [y, m] = ym.split('-').map(Number);
  return { year: y, month: m };
}

export function formatYearMonth(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function currentYearMonth(todayIso: string): string {
  const ym = todayIso.slice(0, 7);
  if (!isYearMonth(ym)) {
    throw new RangeError(`Invalid ISO date for year-month: ${todayIso}`);
  }
  return ym;
}

export function addMonthsYm(ym: string, delta: number): string {
  const { year, month } = parseYearMonth(ym);
  const zeroMonth = year * 12 + (month - 1) + delta;
  const targetYear = Math.floor(zeroMonth / 12);
  const targetMonth = (((zeroMonth % 12) + 12) % 12) + 1;
  return formatYearMonth(targetYear, targetMonth);
}

export function monthDateRange(ym: string): { start: string; end: string } {
  const { year, month } = parseYearMonth(ym);
  const lastDay = daysInMonth(year, month);
  return {
    start: `${ym}-01`,
    end: `${ym}-${String(lastDay).padStart(2, '0')}`,
  };
}

/**
 * Computes monthly category budget progress for `targetMonth` in exact integer minor units,
 * including effective-month carry-forward, positive/negative rollover chains, parent-category
 * child spend rollup, and deduplicated workspace totals.
 */
export function computeMonthlyBudgets(input: {
  targetMonth: string;
  categories: ReadonlyArray<BudgetCategoryInput>;
  budgetRows: ReadonlyArray<BudgetRuleInput>;
  monthlySplits: ReadonlyArray<MonthlyCategorySplitInput>;
}): BudgetMonthSnapshot {
  const { targetMonth, categories, budgetRows, monthlySplits } = input;
  parseYearMonth(targetMonth);

  const categoryMap = new Map<string, BudgetCategoryInput>();
  const childrenByParent = new Map<string, string[]>();
  for (const cat of categories) {
    categoryMap.set(cat.id, cat);
    if (cat.parentId) {
      const list = childrenByParent.get(cat.parentId) ?? [];
      list.push(cat.id);
      childrenByParent.set(cat.parentId, list);
    }
  }

  // categoryId -> (yearMonth -> netAmountCents)
  const splitByCatMonth = new Map<string, Map<string, bigint>>();
  for (const s of monthlySplits) {
    let byMonth = splitByCatMonth.get(s.categoryId);
    if (!byMonth) {
      byMonth = new Map();
      splitByCatMonth.set(s.categoryId, byMonth);
    }
    byMonth.set(
      s.yearMonth,
      (byMonth.get(s.yearMonth) ?? 0n) + BigInt(assertMinorUnits(s.netAmountCents)),
    );
  }

  function getSpendForMonth(categoryId: string, ym: string, includeChildren: boolean): bigint {
    let net = splitByCatMonth.get(categoryId)?.get(ym) ?? 0n;
    if (includeChildren) {
      const children = childrenByParent.get(categoryId) ?? [];
      for (const childId of children) {
        net += splitByCatMonth.get(childId)?.get(ym) ?? 0n;
      }
    }
    // Expenses are stored negative in transaction_splits; refunds are positive and reduce spend.
    return -net;
  }

  const rowsByCategory = new Map<string, BudgetRuleInput[]>();
  for (const row of budgetRows) {
    if (row.effectiveMonth > targetMonth) continue;
    const list = rowsByCategory.get(row.categoryId) ?? [];
    list.push(row);
    rowsByCategory.set(row.categoryId, list);
  }

  const rawItems: BudgetMonthItem[] = [];

  for (const [categoryId, rows] of rowsByCategory.entries()) {
    const cat = categoryMap.get(categoryId);
    if (!cat || cat.kind !== 'expense') continue;

    rows.sort((a, b) => a.effectiveMonth.localeCompare(b.effectiveMonth));
    const includeChildren = cat.parentId === null;

    let rowIdx = 0;
    let cursor = rows[0].effectiveMonth;
    let prevRemaining = 0n;
    let prevRollover = false;

    let finalRow = rows[0];
    let finalBudgeted = 0n;
    let finalRolloverIn = 0n;
    let finalAvailable = 0n;
    let finalSpent = 0n;
    let finalRemaining = 0n;

    for (let guard = 0; guard < MAX_ROLLOVER_MONTHS && cursor <= targetMonth; guard++) {
      while (rowIdx + 1 < rows.length && rows[rowIdx + 1].effectiveMonth <= cursor) {
        rowIdx += 1;
      }
      const active = rows[rowIdx];
      const budgeted = BigInt(assertMinorUnits(active.amountCents));
      const rolloverIn = guard === 0 || !prevRollover ? 0n : prevRemaining;
      const available = budgeted + rolloverIn;
      const spent = getSpendForMonth(categoryId, cursor, includeChildren);
      const remaining = available - spent;

      if (cursor === targetMonth) {
        finalRow = active;
        finalBudgeted = budgeted;
        finalRolloverIn = rolloverIn;
        finalAvailable = available;
        finalSpent = spent;
        finalRemaining = remaining;
        break;
      }

      prevRemaining = remaining;
      prevRollover = active.rollover;
      cursor = addMonthsYm(cursor, 1);
    }

    // Hide budgets that were explicitly zeroed out in an earlier month once rollover is exhausted
    if (
      finalBudgeted === 0n &&
      finalRolloverIn === 0n &&
      finalRow.effectiveMonth < targetMonth
    ) {
      continue;
    }

    const percentUsed = roundPercentBigInt(finalSpent, finalAvailable);
    let status: BudgetStatus = 'ok';
    if (finalRemaining < 0n) {
      status = 'over';
    } else if (finalAvailable > 0n && finalSpent * 100n >= finalAvailable * 80n) {
      status = 'warning';
    }

    const parent = cat.parentId ? categoryMap.get(cat.parentId) : undefined;
    rawItems.push({
      id: finalRow.id,
      categoryId: cat.id,
      parentId: cat.parentId,
      categoryName: cat.name,
      categoryPresetKey: cat.presetKey,
      parentName: parent?.name ?? null,
      parentPresetKey: parent?.presetKey ?? null,
      effectiveMonth: finalRow.effectiveMonth,
      isInherited: finalRow.effectiveMonth < targetMonth,
      rollover: finalRow.rollover,
      budgetedCents: toSafeNumber(finalBudgeted),
      rolloverInCents: toSafeNumber(finalRolloverIn),
      availableCents: toSafeNumber(finalAvailable),
      spentCents: toSafeNumber(finalSpent),
      remainingCents: toSafeNumber(finalRemaining),
      percentUsed,
      status,
      coveredByParentBudget: false,
    });
  }

  const budgetedIds = new Set(rawItems.map((i) => i.categoryId));
  for (const item of rawItems) {
    item.coveredByParentBudget = item.parentId !== null && budgetedIds.has(item.parentId);
  }

  // Deterministic ordering: group by parent sortOrder then parent before children
  rawItems.sort((a, b) => {
    const aCat = categoryMap.get(a.categoryId)!;
    const bCat = categoryMap.get(b.categoryId)!;
    const aParent = a.parentId ? categoryMap.get(a.parentId) : aCat;
    const bParent = b.parentId ? categoryMap.get(b.parentId) : bCat;
    const pOrderDiff = (aParent?.sortOrder ?? 0) - (bParent?.sortOrder ?? 0);
    if (pOrderDiff !== 0) return pOrderDiff;
    const pNameDiff = (aParent?.name ?? '').localeCompare(bParent?.name ?? '');
    if (pNameDiff !== 0) return pNameDiff;
    if (a.parentId === null && b.parentId !== null) return -1;
    if (a.parentId !== null && b.parentId === null) return 1;
    if (aCat.sortOrder !== bCat.sortOrder) return aCat.sortOrder - bCat.sortOrder;
    return aCat.name.localeCompare(bCat.name);
  });

  let totalBudgeted = 0n;
  let totalRolloverIn = 0n;
  let totalAvailable = 0n;
  let totalSpent = 0n;
  let totalRemaining = 0n;
  let overBudgetCount = 0;

  for (const item of rawItems) {
    if (item.status === 'over') {
      overBudgetCount += 1;
    }
    if (item.coveredByParentBudget) continue;
    totalBudgeted += BigInt(item.budgetedCents);
    totalRolloverIn += BigInt(item.rolloverInCents);
    totalAvailable += BigInt(item.availableCents);
    totalSpent += BigInt(item.spentCents);
    totalRemaining += BigInt(item.remainingCents);
  }

  return {
    month: targetMonth,
    items: rawItems,
    totalBudgetedCents: toSafeNumber(totalBudgeted),
    totalRolloverInCents: toSafeNumber(totalRolloverIn),
    totalAvailableCents: toSafeNumber(totalAvailable),
    totalSpentCents: toSafeNumber(totalSpent),
    totalRemainingCents: toSafeNumber(totalRemaining),
    overBudgetCount,
  };
}

export interface LinkedRecurringRuleSummary {
  id: string;
  name: string;
  amountCents: number;
  normalizedMonthlyCents: number;
  nextDueDate: string;
  status: RecurringStatus;
}

/**
 * Resolves a goal's effective target amount, target date, and monthly contribution when linked to a
 * recurring bill or subscription. Active linked rules keep target amount and due date live-synced;
 * paused, cancelled, or deleted rules gracefully fall back to the goal's stored values.
 */
export function resolveGoalWithLinkedRule<
  T extends Pick<
    SavingsGoalInput,
    'targetAmountCents' | 'targetDate' | 'monthlyContributionCents'
  >,
>(
  goal: T,
  linkedRule: LinkedRecurringRuleSummary | null | undefined,
): {
  targetAmountCents: number;
  targetDate: string | null;
  monthlyContributionCents: number | null;
  isSyncedToRule: boolean;
} {
  if (linkedRule && linkedRule.status === 'active') {
    return {
      targetAmountCents: assertMinorUnits(linkedRule.amountCents),
      targetDate: linkedRule.nextDueDate,
      monthlyContributionCents:
        goal.monthlyContributionCents !== null && goal.monthlyContributionCents > 0
          ? goal.monthlyContributionCents
          : linkedRule.normalizedMonthlyCents > 0
            ? linkedRule.normalizedMonthlyCents
            : null,
      isSyncedToRule: true,
    };
  }
  return {
    targetAmountCents: goal.targetAmountCents,
    targetDate: goal.targetDate,
    monthlyContributionCents: goal.monthlyContributionCents,
    isSyncedToRule: false,
  };
}

/**
 * Computes exact progress, ceiling monthly-needed pace, and ETA for a linked or virtual savings goal.
 */
export function computeSavingsGoalProgress(input: {
  goal: Pick<
    SavingsGoalInput,
    'mode' | 'targetAmountCents' | 'earmarkedCents' | 'monthlyContributionCents' | 'targetDate'
  >;
  today: string;
  accountBalanceCents: number | null;
  scheduledMonthlyTransferCents?: number;
}): SavingsGoalProgress {
  const { goal, today, accountBalanceCents, scheduledMonthlyTransferCents = 0 } = input;
  const target = BigInt(assertMinorUnits(goal.targetAmountCents));
  if (target <= 0n) {
    throw new RangeError(`Goal target amount must be positive, got: ${goal.targetAmountCents}`);
  }

  const current =
    goal.mode === 'linked'
      ? BigInt(assertMinorUnits(accountBalanceCents ?? 0))
      : BigInt(assertMinorUnits(goal.earmarkedCents));

  const isReached = current >= target;
  const remaining = isReached ? 0n : target - current;
  const overTarget = isReached ? current - target : 0n;
  const percentComplete = roundPercentBigInt(current, target);

  let monthsRemaining: number | null = null;
  let isPastDue = false;
  let monthlyNeededCents: number | null = null;

  if (goal.targetDate) {
    if (goal.targetDate <= today) {
      monthsRemaining = 0;
      isPastDue = !isReached;
      if (!isReached) {
        monthlyNeededCents = toSafeNumber(remaining);
      }
    } else {
      const tParts = parseIsoDateParts(today);
      const dParts = parseIsoDateParts(goal.targetDate);
      const rawMonths =
        (dParts.year - tParts.year) * 12 +
        (dParts.month - tParts.month) +
        (dParts.day > tParts.day ? 1 : 0);
      monthsRemaining = Math.max(1, rawMonths);
      if (!isReached) {
        monthlyNeededCents = toSafeNumber(ceilDivBigInt(remaining, BigInt(monthsRemaining)));
      }
    }
  }

  const explicitPace =
    goal.monthlyContributionCents !== null && goal.monthlyContributionCents > 0
      ? assertMinorUnits(goal.monthlyContributionCents)
      : null;
  const scheduledPace =
    goal.mode === 'linked' && scheduledMonthlyTransferCents > 0
      ? assertMinorUnits(scheduledMonthlyTransferCents)
      : null;
  const effectiveMonthlyPaceCents = explicitPace ?? scheduledPace;

  let etaMonths: number | null = null;
  let etaDate: string | null = null;
  if (!isReached && effectiveMonthlyPaceCents !== null && effectiveMonthlyPaceCents > 0) {
    const monthsBig = ceilDivBigInt(remaining, BigInt(effectiveMonthlyPaceCents));
    if (monthsBig <= BigInt(MAX_ETA_MONTHS)) {
      etaMonths = Number(monthsBig);
      const anchorDay = parseIsoDateParts(today).day;
      etaDate = addMonthsClamped(today, etaMonths, anchorDay);
    }
  }

  let onTrack: boolean | null = null;
  if (isReached) {
    onTrack = true;
  } else if (goal.targetDate && effectiveMonthlyPaceCents !== null && monthlyNeededCents !== null) {
    onTrack = !isPastDue && effectiveMonthlyPaceCents >= monthlyNeededCents;
  }

  return {
    currentCents: toSafeNumber(current),
    remainingCents: toSafeNumber(remaining),
    overTargetCents: toSafeNumber(overTarget),
    isReached,
    percentComplete,
    monthsRemaining,
    isPastDue,
    monthlyNeededCents,
    effectiveMonthlyPaceCents,
    etaMonths,
    etaDate,
    onTrack,
  };
}

/**
 * Computes per-account virtual goal earmarks and remaining unallocated ("free") balance.
 */
export function computeAccountGoalAllocations(
  accounts: ReadonlyArray<{ id: string; currentBalanceCents: number }>,
  goals: ReadonlyArray<Pick<SavingsGoalInput, 'mode' | 'accountId' | 'earmarkedCents' | 'isArchived'>>,
): Map<string, AccountGoalAllocation> {
  const earmarkedByAccount = new Map<string, { sum: bigint; count: number }>();

  for (const goal of goals) {
    if (goal.isArchived || goal.mode !== 'virtual' || !goal.accountId) continue;
    const prev = earmarkedByAccount.get(goal.accountId) ?? { sum: 0n, count: 0 };
    prev.sum += BigInt(Math.max(0, assertMinorUnits(goal.earmarkedCents)));
    prev.count += 1;
    earmarkedByAccount.set(goal.accountId, prev);
  }

  const result = new Map<string, AccountGoalAllocation>();
  for (const acc of accounts) {
    const entry = earmarkedByAccount.get(acc.id);
    const earmarked = entry?.sum ?? 0n;
    const balance = BigInt(assertMinorUnits(acc.currentBalanceCents));
    result.set(acc.id, {
      accountId: acc.id,
      earmarkedGoalsCents: toSafeNumber(earmarked),
      freeBalanceCents: toSafeNumber(balance - earmarked),
      activeVirtualGoalCount: entry?.count ?? 0,
    });
  }

  return result;
}

/**
 * Sums normalized monthly incoming transfers/income for each destination account from active rules,
 * used as fallback ETA pace for linked savings goals.
 */
export function computeScheduledMonthlyInflowsByAccount(
  rules: ReadonlyArray<
    Pick<
      SafeToSpendRuleInput,
      'kind' | 'accountId' | 'transferAccountId' | 'amountCents' | 'frequency' | 'interval' | 'status'
    >
  >,
): Map<string, number> {
  const totals = new Map<string, bigint>();
  for (const rule of rules) {
    if (rule.status !== 'active') continue;
    const targetAccId =
      rule.kind === 'transfer'
        ? rule.transferAccountId
        : rule.kind === 'income'
          ? rule.accountId
          : null;
    if (!targetAccId) continue;
    const norm = normalizeSubscriptionCents(rule.amountCents, rule.frequency, rule.interval);
    totals.set(targetAccId, (totals.get(targetAccId) ?? 0n) + BigInt(norm.monthlyCents));
  }

  const out = new Map<string, number>();
  for (const [accId, sum] of totals.entries()) {
    out.set(accId, toSafeNumber(sum));
  }
  return out;
}

/**
 * Computes Safe-to-Spend in exact integer minor units without double-counting:
 *   Liquid cash (checking + cash + credit_card in workspace currency)
 *   - Unpaid active scheduled expenses & transfers leaving liquid accounts (overdue + rest of month)
 *   - Remaining positive unspent monthly budgets net of scheduled bills in matching categories/children
 *   - Active virtual goal earmarks on liquid accounts/book (and linked goals on liquid accounts only)
 */
export function computeSafeToSpend(input: {
  today: string;
  workspaceCurrency: string;
  lowBalanceThresholdCents: number;
  accounts: ReadonlyArray<SafeToSpendAccountInput>;
  categories: ReadonlyArray<Pick<BudgetCategoryInput, 'id' | 'parentId'>>;
  rules: ReadonlyArray<SafeToSpendRuleInput>;
  budgetSnapshot: BudgetMonthSnapshot;
  goals: ReadonlyArray<
    Pick<SavingsGoalInput, 'mode' | 'accountId' | 'earmarkedCents' | 'isArchived'>
  >;
}): SafeToSpendResult {
  const {
    today,
    workspaceCurrency,
    lowBalanceThresholdCents,
    accounts,
    categories,
    rules,
    budgetSnapshot,
    goals,
  } = input;

  const month = currentYearMonth(today);
  const { end: monthEnd } = monthDateRange(month);

  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const liquidAccounts = accounts.filter(
    (a) => !a.isArchived && a.currency === workspaceCurrency && LIQUID_ACCOUNT_TYPES.has(a.type),
  );
  const liquidIds = new Set(liquidAccounts.map((a) => a.id));

  let liquidBalance = 0n;
  for (const acc of liquidAccounts) {
    liquidBalance += BigInt(assertMinorUnits(acc.currentBalanceCents));
  }

  // Expand active scheduled expenses and transfers leaving liquid accounts up to monthEnd
  let upcomingBills = 0n;
  const scheduledByCategory = new Map<string, bigint>();

  for (const rule of rules) {
    if (rule.status !== 'active') continue;
    if (rule.endDate && rule.nextDueDate > rule.endDate) continue;

    const expandFrom = rule.nextDueDate < today ? rule.nextDueDate : today;
    const occurrences = expandRuleOccurrences(rule, expandFrom, monthEnd, 100);
    if (occurrences.length === 0) continue;

    const count = BigInt(occurrences.length);
    const amt = BigInt(assertMinorUnits(rule.amountCents));

    if (rule.kind === 'expense' && liquidIds.has(rule.accountId)) {
      upcomingBills += amt * count;
      for (const split of rule.splits) {
        if (!split.categoryId) continue;
        const splitMag = BigInt(Math.abs(assertMinorUnits(split.amountCents)));
        scheduledByCategory.set(
          split.categoryId,
          (scheduledByCategory.get(split.categoryId) ?? 0n) + splitMag * count,
        );
      }
    } else if (
      rule.kind === 'transfer' &&
      liquidIds.has(rule.accountId) &&
      (!rule.transferAccountId || !liquidIds.has(rule.transferAccountId))
    ) {
      // Scheduled transfer leaving liquid cash (e.g. Checking -> Savings or Loan)
      upcomingBills += amt * count;
    }
  }

  // Map parentId -> childIds for parent-budget scheduled deduplication
  const childrenByParent = new Map<string, string[]>();
  for (const cat of categories) {
    if (cat.parentId) {
      const list = childrenByParent.get(cat.parentId) ?? [];
      list.push(cat.id);
      childrenByParent.set(cat.parentId, list);
    }
  }

  let unspentBudgets = 0n;
  for (const item of budgetSnapshot.items) {
    if (item.coveredByParentBudget) continue;
    if (item.remainingCents <= 0) continue;

    let coveredScheduled = scheduledByCategory.get(item.categoryId) ?? 0n;
    if (item.parentId === null) {
      const children = childrenByParent.get(item.categoryId) ?? [];
      for (const childId of children) {
        coveredScheduled += scheduledByCategory.get(childId) ?? 0n;
      }
    }

    const rawRemaining = BigInt(item.remainingCents);
    if (rawRemaining > coveredScheduled) {
      unspentBudgets += rawRemaining - coveredScheduled;
    }
  }

  // Earmarked goals against liquid accounts or book-wide (skip non-liquid accounts like Savings)
  let earmarkedGoals = 0n;
  const reservedLinkedAccounts = new Set<string>();

  for (const goal of goals) {
    if (goal.isArchived) continue;
    if (goal.mode === 'virtual') {
      if (goal.accountId === null || liquidIds.has(goal.accountId)) {
        earmarkedGoals += BigInt(Math.max(0, assertMinorUnits(goal.earmarkedCents)));
      }
    } else if (goal.mode === 'linked' && goal.accountId && liquidIds.has(goal.accountId)) {
      if (!reservedLinkedAccounts.has(goal.accountId)) {
        reservedLinkedAccounts.add(goal.accountId);
        const bal = accountById.get(goal.accountId)?.currentBalanceCents ?? 0;
        earmarkedGoals += BigInt(Math.max(0, assertMinorUnits(bal)));
      }
    }
  }

  const safeToSpend = liquidBalance - upcomingBills - unspentBudgets - earmarkedGoals;
  const safeNum = toSafeNumber(safeToSpend);
  let status: BalanceWarningStatus = 'ok';
  if (safeNum < 0) {
    status = 'negative';
  } else if (safeNum < lowBalanceThresholdCents) {
    status = 'low';
  }

  return {
    month,
    currency: workspaceCurrency,
    liquidBalanceCents: toSafeNumber(liquidBalance),
    upcomingBillsCents: toSafeNumber(upcomingBills),
    unspentBudgetsCents: toSafeNumber(unspentBudgets),
    earmarkedGoalsCents: toSafeNumber(earmarkedGoals),
    safeToSpendCents: safeNum,
    status,
  };
}
