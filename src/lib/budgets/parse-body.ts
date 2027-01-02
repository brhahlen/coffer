import { SAVINGS_GOAL_MODES, type SavingsGoalMode } from '@/db/schema';
import {
  isIsoDate,
  isUuid,
  parseMinorUnitsInput,
  parseOptionalMemo,
  parseRequiredName,
  todayIsoDate,
} from '@/lib/ledger/validation';
import { isYearMonth } from './engine';

export interface UpsertBudgetInput {
  categoryId: string;
  effectiveMonth: string;
  amountCents: number;
  rollover: boolean;
}

export interface PatchBudgetInput {
  amountCents?: number;
  rollover?: boolean;
}

export interface CreateSavingsGoalInput {
  name: string;
  mode: SavingsGoalMode;
  accountId: string | null;
  recurringRuleId: string | null;
  targetAmountCents: number;
  earmarkedCents: number;
  monthlyContributionCents: number | null;
  targetDate: string | null;
  notes: string | null;
}

export interface PatchSavingsGoalInput {
  name?: string;
  mode?: SavingsGoalMode;
  accountId?: string | null;
  recurringRuleId?: string | null;
  targetAmountCents?: number;
  earmarkedCents?: number;
  earmarkDeltaCents?: number;
  monthlyContributionCents?: number | null;
  targetDate?: string | null;
  notes?: string | null;
  isArchived?: boolean;
}

export interface ReleaseGoalInput {
  amountCents: number;
  transferToAccountId: string | null;
  date: string;
  memo: string | null;
}

export function isSavingsGoalMode(value: unknown): value is SavingsGoalMode {
  return typeof value === 'string' && (SAVINGS_GOAL_MODES as readonly string[]).includes(value);
}

export function parseUpsertBudgetBody(
  body: Record<string, unknown> | null,
): { ok: true; data: UpsertBudgetInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Invalid JSON body' };
  }
  if (!isUuid(body.categoryId)) {
    return { ok: false, error: 'categoryId must be a valid UUID' };
  }
  if (!isYearMonth(body.effectiveMonth)) {
    return { ok: false, error: 'effectiveMonth must be formatted YYYY-MM' };
  }
  const amountCents = parseMinorUnitsInput(body.amountCents ?? body.amount);
  if (amountCents === null || amountCents < 0) {
    return { ok: false, error: 'Budget amount must be a non-negative monetary amount' };
  }
  const rollover = body.rollover === undefined ? false : Boolean(body.rollover);
  return {
    ok: true,
    data: {
      categoryId: body.categoryId,
      effectiveMonth: body.effectiveMonth,
      amountCents,
      rollover,
    },
  };
}

export function parsePatchBudgetBody(
  body: Record<string, unknown> | null,
): { ok: true; data: PatchBudgetInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Invalid JSON body' };
  }
  const data: PatchBudgetInput = {};
  if (body.amountCents !== undefined || body.amount !== undefined) {
    const amountCents = parseMinorUnitsInput(body.amountCents ?? body.amount);
    if (amountCents === null || amountCents < 0) {
      return { ok: false, error: 'Budget amount must be a non-negative monetary amount' };
    }
    data.amountCents = amountCents;
  }
  if (body.rollover !== undefined) {
    if (typeof body.rollover !== 'boolean') {
      return { ok: false, error: 'rollover must be a boolean' };
    }
    data.rollover = body.rollover;
  }
  if (data.amountCents === undefined && data.rollover === undefined) {
    return { ok: false, error: 'Provide amount or rollover to update' };
  }
  return { ok: true, data };
}

function parseOptionalPositiveMinorUnits(
  value: unknown,
  fieldLabel: string,
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === '') {
    return { ok: true, value: null };
  }
  const parsed = parseMinorUnitsInput(value);
  if (parsed === null || parsed <= 0) {
    return { ok: false, error: `${fieldLabel} must be a positive monetary amount` };
  }
  return { ok: true, value: parsed };
}

function parseOptionalAccountId(
  value: unknown,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === '') {
    return { ok: true, value: null };
  }
  if (!isUuid(value)) {
    return { ok: false, error: 'accountId must be a valid UUID' };
  }
  return { ok: true, value };
}

function parseOptionalTargetDate(
  value: unknown,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === '') {
    return { ok: true, value: null };
  }
  if (!isIsoDate(value)) {
    return { ok: false, error: 'targetDate must be a valid YYYY-MM-DD date' };
  }
  return { ok: true, value };
}

export function parseCreateGoalBody(
  body: Record<string, unknown> | null,
): { ok: true; data: CreateSavingsGoalInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Invalid JSON body' };
  }
  const name = parseRequiredName(body.name, 120);
  if (!name) {
    return { ok: false, error: 'Goal name is required (max 120 characters)' };
  }
  const mode: SavingsGoalMode = body.mode === undefined ? 'virtual' : (body.mode as SavingsGoalMode);
  if (!isSavingsGoalMode(mode)) {
    return { ok: false, error: 'mode must be "linked" or "virtual"' };
  }

  const accRes = parseOptionalAccountId(body.accountId);
  if (!accRes.ok) return accRes;
  if (mode === 'linked' && !accRes.value) {
    return { ok: false, error: 'Linked goals require an account' };
  }

  let recurringRuleId: string | null = null;
  if (body.recurringRuleId !== undefined && body.recurringRuleId !== null && body.recurringRuleId !== '') {
    if (!isUuid(body.recurringRuleId)) {
      return { ok: false, error: 'recurringRuleId must be a valid UUID' };
    }
    recurringRuleId = body.recurringRuleId;
  }

  const targetAmountCents = parseMinorUnitsInput(body.targetAmountCents ?? body.targetAmount);
  if (targetAmountCents === null || targetAmountCents <= 0) {
    return { ok: false, error: 'Target amount must be a positive monetary amount' };
  }

  let earmarkedCents = 0;
  if (mode === 'virtual' && (body.earmarkedCents !== undefined || body.earmarked !== undefined)) {
    const raw = body.earmarkedCents ?? body.earmarked;
    if (raw !== '' && raw !== null) {
      const parsed = parseMinorUnitsInput(raw);
      if (parsed === null || parsed < 0) {
        return { ok: false, error: 'Earmarked amount must be non-negative' };
      }
      earmarkedCents = parsed;
    }
  }

  const monthlyRes = parseOptionalPositiveMinorUnits(
    body.monthlyContributionCents ?? body.monthlyContribution,
    'Monthly contribution',
  );
  if (!monthlyRes.ok) return monthlyRes;

  const dateRes = parseOptionalTargetDate(body.targetDate);
  if (!dateRes.ok) return dateRes;

  const notes = parseOptionalMemo(body.notes, 500);
  if (notes === undefined && body.notes !== undefined) {
    return { ok: false, error: 'Notes must be a string (max 500 characters)' };
  }

  return {
    ok: true,
    data: {
      name,
      mode,
      accountId: accRes.value,
      recurringRuleId,
      targetAmountCents,
      earmarkedCents,
      monthlyContributionCents: monthlyRes.value,
      targetDate: dateRes.value,
      notes: notes ?? null,
    },
  };
}

export function parsePatchGoalBody(
  body: Record<string, unknown> | null,
): { ok: true; data: PatchSavingsGoalInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Invalid JSON body' };
  }

  const data: PatchSavingsGoalInput = {};

  if (body.name !== undefined) {
    const name = parseRequiredName(body.name, 120);
    if (!name) return { ok: false, error: 'Goal name is required (max 120 characters)' };
    data.name = name;
  }

  if (body.mode !== undefined) {
    if (!isSavingsGoalMode(body.mode)) {
      return { ok: false, error: 'mode must be "linked" or "virtual"' };
    }
    data.mode = body.mode;
  }

  if (body.accountId !== undefined) {
    const accRes = parseOptionalAccountId(body.accountId);
    if (!accRes.ok) return accRes;
    data.accountId = accRes.value;
  }

  if (body.recurringRuleId !== undefined) {
    if (body.recurringRuleId === null || body.recurringRuleId === '') {
      data.recurringRuleId = null;
    } else if (!isUuid(body.recurringRuleId)) {
      return { ok: false, error: 'recurringRuleId must be a valid UUID' };
    } else {
      data.recurringRuleId = body.recurringRuleId;
    }
  }

  if (body.targetAmountCents !== undefined || body.targetAmount !== undefined) {
    const targetAmountCents = parseMinorUnitsInput(body.targetAmountCents ?? body.targetAmount);
    if (targetAmountCents === null || targetAmountCents <= 0) {
      return { ok: false, error: 'Target amount must be a positive monetary amount' };
    }
    data.targetAmountCents = targetAmountCents;
  }

  if (body.earmarkedCents !== undefined || body.earmarked !== undefined) {
    const earmarked = parseMinorUnitsInput(body.earmarkedCents ?? body.earmarked);
    if (earmarked === null || earmarked < 0) {
      return { ok: false, error: 'Earmarked amount must be non-negative' };
    }
    data.earmarkedCents = earmarked;
  }

  if (body.earmarkDeltaCents !== undefined || body.earmarkDelta !== undefined) {
    const delta = parseMinorUnitsInput(body.earmarkDeltaCents ?? body.earmarkDelta);
    if (delta === null || delta === 0) {
      return { ok: false, error: 'Adjustment amount must be a non-zero monetary amount' };
    }
    data.earmarkDeltaCents = delta;
  }

  if (body.monthlyContributionCents !== undefined || body.monthlyContribution !== undefined) {
    const monthlyRes = parseOptionalPositiveMinorUnits(
      body.monthlyContributionCents ?? body.monthlyContribution,
      'Monthly contribution',
    );
    if (!monthlyRes.ok) return monthlyRes;
    data.monthlyContributionCents = monthlyRes.value;
  }

  if (body.targetDate !== undefined) {
    const dateRes = parseOptionalTargetDate(body.targetDate);
    if (!dateRes.ok) return dateRes;
    data.targetDate = dateRes.value;
  }

  if (body.notes !== undefined) {
    const notes = parseOptionalMemo(body.notes, 500);
    if (notes === undefined) {
      return { ok: false, error: 'Notes must be a string (max 500 characters)' };
    }
    data.notes = notes;
  }

  if (body.isArchived !== undefined) {
    if (typeof body.isArchived !== 'boolean') {
      return { ok: false, error: 'isArchived must be a boolean' };
    }
    data.isArchived = body.isArchived;
  }

  if (Object.keys(data).length === 0) {
    return { ok: false, error: 'No fields provided to update' };
  }

  return { ok: true, data };
}

export function parseReleaseGoalBody(
  body: Record<string, unknown> | null,
): { ok: true; data: ReleaseGoalInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Invalid JSON body' };
  }

  const amountCents = parseMinorUnitsInput(body.amountCents ?? body.amount);
  if (amountCents === null || amountCents <= 0) {
    return { ok: false, error: 'Release amount must be a positive monetary amount' };
  }

  const toAccRes = parseOptionalAccountId(body.transferToAccountId);
  if (!toAccRes.ok) {
    return { ok: false, error: 'transferToAccountId must be a valid UUID' };
  }

  const rawDate = body.date === undefined || body.date === null || body.date === ''
    ? todayIsoDate()
    : body.date;
  if (!isIsoDate(rawDate)) {
    return { ok: false, error: 'date must be a valid YYYY-MM-DD date' };
  }

  const memo = parseOptionalMemo(body.memo, 500);
  if (memo === undefined && body.memo !== undefined) {
    return { ok: false, error: 'Memo must be a string (max 500 characters)' };
  }

  return {
    ok: true,
    data: {
      amountCents,
      transferToAccountId: toAccRes.value,
      date: rawDate,
      memo: memo ?? null,
    },
  };
}
