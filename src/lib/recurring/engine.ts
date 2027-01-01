import type { RecurrenceFrequency, RecurringKind, RecurringStatus } from '@/db/schema';
import { assertMinorUnits } from '@/lib/money';

export const PROJECTION_HORIZONS = [30, 60, 90, 365] as const;
export type ProjectionHorizon = (typeof PROJECTION_HORIZONS)[number];

export interface RecurrenceRuleSchedule {
  frequency: RecurrenceFrequency;
  interval: number;
  startDate: string;
  nextDueDate: string;
  endDate: string | null;
  status: RecurringStatus;
}

export interface ProjectionAccountInput {
  id: string;
  name: string;
  currency: string;
  currentBalanceCents: number;
}

export interface ProjectionRuleInput extends RecurrenceRuleSchedule {
  id: string;
  kind: RecurringKind;
  accountId: string;
  transferAccountId: string | null;
  amountCents: number;
}

export type BalanceWarningStatus = 'ok' | 'low' | 'negative';

export interface ProjectionPoint {
  date: string;
  balanceCents: number;
  deltaCents: number;
}

export interface AccountProjectionSummary {
  accountId: string;
  accountName: string;
  currency: string;
  currentBalanceCents: number;
  scheduledNetCents: number;
  projectedEndCents: number;
  lowestBalanceCents: number;
  lowestBalanceDate: string;
  status: BalanceWarningStatus;
}

export interface ProjectedBalancesResult {
  horizonDays: number;
  startDate: string;
  endDate: string;
  currency: string;
  currentBalanceCents: number;
  scheduledNetCents: number;
  projectedEndCents: number;
  lowestBalanceCents: number;
  lowestBalanceDate: string;
  status: BalanceWarningStatus;
  overdueRuleCount: number;
  points: ProjectionPoint[];
  perAccount: AccountProjectionSummary[];
}

const MS_PER_DAY = 86_400_000;

export function parseIsoDateParts(iso: string): { year: number; month: number; day: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function formatIsoDateParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDaysIso(iso: string, days: number): string {
  const { year, month, day } = parseIsoDateParts(iso);
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  return formatIsoDateParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/**
 * Advances an ISO date by `months` while pinning the day-of-month to `anchorDay`
 * clamped to the target month's length (e.g. Jan 31 -> Feb 28/29 -> Mar 31).
 */
export function addMonthsClamped(iso: string, months: number, anchorDay: number): string {
  const { year, month } = parseIsoDateParts(iso);
  const zeroMonth = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(zeroMonth / 12);
  const targetMonth = ((zeroMonth % 12) + 12) % 12 + 1;
  const clampedDay = Math.min(Math.max(1, anchorDay), daysInMonth(targetYear, targetMonth));
  return formatIsoDateParts(targetYear, targetMonth, clampedDay);
}

export function daysUntilIsoDate(fromIso: string, toIso: string): number {
  const a = parseIsoDateParts(fromIso);
  const b = parseIsoDateParts(toIso);
  const aMs = Date.UTC(a.year, a.month - 1, a.day);
  const bMs = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((bMs - aMs) / MS_PER_DAY);
}

export function stepOccurrenceDate(
  currentIso: string,
  frequency: RecurrenceFrequency,
  interval: number,
  anchorDay: number,
): string {
  if (!Number.isInteger(interval) || interval < 1) {
    throw new RangeError(`Recurrence interval must be a positive integer, got: ${interval}`);
  }
  switch (frequency) {
    case 'weekly':
      return addDaysIso(currentIso, 7 * interval);
    case 'biweekly':
      return addDaysIso(currentIso, 14 * interval);
    case 'monthly':
      return addMonthsClamped(currentIso, interval, anchorDay);
    case 'quarterly':
      return addMonthsClamped(currentIso, 3 * interval, anchorDay);
    case 'yearly':
      return addMonthsClamped(currentIso, 12 * interval, anchorDay);
  }
}

export function expandRuleOccurrences(
  rule: RecurrenceRuleSchedule,
  rangeStart: string,
  rangeEnd: string,
  maxOccurrences = 400,
): string[] {
  if (rule.status !== 'active') {
    return [];
  }
  if (rangeEnd < rangeStart) {
    return [];
  }
  const effectiveEnd = rule.endDate && rule.endDate < rangeEnd ? rule.endDate : rangeEnd;
  if (rule.nextDueDate > effectiveEnd) {
    return [];
  }

  const anchorDay = parseIsoDateParts(rule.startDate).day;
  const results: string[] = [];
  let cursor = rule.nextDueDate;

  // Hard guard prevents infinite loops on pathological ranges
  for (let guard = 0; guard < 2000 && cursor <= effectiveEnd && results.length < maxOccurrences; guard++) {
    if (cursor >= rangeStart) {
      results.push(cursor);
    }
    const next = stepOccurrenceDate(cursor, rule.frequency, rule.interval, anchorDay);
    if (next <= cursor) break;
    cursor = next;
  }

  return results;
}

function roundDivBigInt(numerator: bigint, denominator: bigint): number {
  const half = denominator / 2n;
  const rounded = (numerator + half) / denominator;
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER) || rounded < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError(`Normalized amount exceeds safe integer minor units: ${rounded}`);
  }
  return Number(rounded);
}

/**
 * Normalizes a recurring amount (positive minor units) to monthly and yearly equivalents
 * using exact BigInt half-up rational arithmetic (never floating-point multiplication).
 */
export function normalizeSubscriptionCents(
  amountCents: number,
  frequency: RecurrenceFrequency,
  interval = 1,
): { monthlyCents: number; yearlyCents: number } {
  const safeAmount = assertMinorUnits(amountCents);
  if (safeAmount < 0) {
    throw new RangeError(`Subscription amount must be non-negative, got: ${amountCents}`);
  }
  if (!Number.isInteger(interval) || interval < 1) {
    throw new RangeError(`Recurrence interval must be a positive integer, got: ${interval}`);
  }

  const amt = BigInt(safeAmount);
  const step = BigInt(interval);

  switch (frequency) {
    case 'monthly':
      return {
        monthlyCents: roundDivBigInt(amt, step),
        yearlyCents: roundDivBigInt(amt * 12n, step),
      };
    case 'quarterly':
      return {
        monthlyCents: roundDivBigInt(amt, 3n * step),
        yearlyCents: roundDivBigInt(amt * 4n, step),
      };
    case 'yearly':
      return {
        monthlyCents: roundDivBigInt(amt, 12n * step),
        yearlyCents: roundDivBigInt(amt, step),
      };
    case 'weekly':
      return {
        monthlyCents: roundDivBigInt(amt * 13n, 3n * step),
        yearlyCents: roundDivBigInt(amt * 52n, step),
      };
    case 'biweekly':
      return {
        monthlyCents: roundDivBigInt(amt * 13n, 6n * step),
        yearlyCents: roundDivBigInt(amt * 26n, step),
      };
  }
}

function classifyBalanceStatus(
  lowestBalanceCents: number,
  lowBalanceThresholdCents: number,
): BalanceWarningStatus {
  if (lowestBalanceCents < 0) return 'negative';
  if (lowestBalanceCents < lowBalanceThresholdCents) return 'low';
  return 'ok';
}

function toSafeNumber(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError(`Projected balance exceeds safe integer minor units: ${value}`);
  }
  return Number(value);
}

export function computeProjectedBalances(input: {
  accounts: ReadonlyArray<ProjectionAccountInput>;
  rules: ReadonlyArray<ProjectionRuleInput>;
  today: string;
  horizonDays: number;
  workspaceCurrency: string;
  accountId?: string | null;
  lowBalanceThresholdCents: number;
}): ProjectedBalancesResult {
  const {
    accounts,
    rules,
    today,
    horizonDays,
    workspaceCurrency,
    accountId = null,
    lowBalanceThresholdCents,
  } = input;

  const endDate = addDaysIso(today, horizonDays);
  const accountSet = new Set(accounts.map((a) => a.id));

  // Map: accountId -> (date -> BigInt delta)
  const deltasByAccount = new Map<string, Map<string, bigint>>();
  for (const acc of accounts) {
    deltasByAccount.set(acc.id, new Map());
  }

  let overdueRuleCount = 0;

  for (const rule of rules) {
    if (rule.status !== 'active') continue;
    if (rule.endDate && rule.nextDueDate > rule.endDate) continue;

    if (rule.nextDueDate < today) {
      overdueRuleCount += 1;
    }

    const expandFrom = rule.nextDueDate < today ? rule.nextDueDate : today;
    const occurrences = expandRuleOccurrences(rule, expandFrom, endDate, 500);
    const amt = BigInt(assertMinorUnits(rule.amountCents));

    for (const occDate of occurrences) {
      // Bucket overdue unpaid occurrences onto day 0 so cashflow risk stays visible
      const bucketDate = occDate < today ? today : occDate;

      if (rule.kind === 'expense') {
        const map = deltasByAccount.get(rule.accountId);
        if (map) map.set(bucketDate, (map.get(bucketDate) ?? 0n) - amt);
      } else if (rule.kind === 'income') {
        const map = deltasByAccount.get(rule.accountId);
        if (map) map.set(bucketDate, (map.get(bucketDate) ?? 0n) + amt);
      } else if (rule.kind === 'transfer') {
        const fromMap = deltasByAccount.get(rule.accountId);
        if (fromMap) fromMap.set(bucketDate, (fromMap.get(bucketDate) ?? 0n) - amt);
        if (rule.transferAccountId && accountSet.has(rule.transferAccountId)) {
          const toMap = deltasByAccount.get(rule.transferAccountId);
          if (toMap) toMap.set(bucketDate, (toMap.get(bucketDate) ?? 0n) + amt);
        }
      }
    }
  }

  const dates: string[] = [];
  for (let i = 0; i <= horizonDays; i++) {
    dates.push(addDaysIso(today, i));
  }

  const perAccount: AccountProjectionSummary[] = accounts.map((acc) => {
    const accDeltas = deltasByAccount.get(acc.id)!;
    const opening = BigInt(assertMinorUnits(acc.currentBalanceCents));
    let running = opening;
    let lowest = opening;
    let lowestDate = today;

    for (const d of dates) {
      const delta = accDeltas.get(d) ?? 0n;
      running += delta;
      if (running < lowest) {
        lowest = running;
        lowestDate = d;
      }
    }

    const lowestNum = toSafeNumber(lowest);
    return {
      accountId: acc.id,
      accountName: acc.name,
      currency: acc.currency,
      currentBalanceCents: acc.currentBalanceCents,
      scheduledNetCents: toSafeNumber(running - opening),
      projectedEndCents: toSafeNumber(running),
      lowestBalanceCents: lowestNum,
      lowestBalanceDate: lowestDate,
      status: classifyBalanceStatus(lowestNum, lowBalanceThresholdCents),
    };
  });

  const focusedAccounts = accountId
    ? accounts.filter((a) => a.id === accountId)
    : accounts.filter((a) => a.currency === workspaceCurrency);

  const focusedCurrency =
    accountId && focusedAccounts[0] ? focusedAccounts[0].currency : workspaceCurrency;

  let currentTotal = 0n;
  for (const acc of focusedAccounts) {
    currentTotal += BigInt(assertMinorUnits(acc.currentBalanceCents));
  }

  let running = currentTotal;
  let lowest = currentTotal;
  let lowestDate = today;
  const points: ProjectionPoint[] = [];

  for (const d of dates) {
    let dayDelta = 0n;
    for (const acc of focusedAccounts) {
      dayDelta += deltasByAccount.get(acc.id)?.get(d) ?? 0n;
    }
    running += dayDelta;
    if (running < lowest) {
      lowest = running;
      lowestDate = d;
    }
    points.push({
      date: d,
      balanceCents: toSafeNumber(running),
      deltaCents: toSafeNumber(dayDelta),
    });
  }

  const lowestNum = toSafeNumber(lowest);

  return {
    horizonDays,
    startDate: today,
    endDate,
    currency: focusedCurrency,
    currentBalanceCents: toSafeNumber(currentTotal),
    scheduledNetCents: toSafeNumber(running - currentTotal),
    projectedEndCents: toSafeNumber(running),
    lowestBalanceCents: lowestNum,
    lowestBalanceDate: lowestDate,
    status: classifyBalanceStatus(lowestNum, lowBalanceThresholdCents),
    overdueRuleCount,
    points,
    perAccount,
  };
}
