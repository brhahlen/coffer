import {
  RECURRENCE_FREQUENCIES,
  RECURRING_KINDS,
  RECURRING_STATUSES,
  type RecurrenceFrequency,
  type RecurringKind,
  type RecurringStatus,
} from '@/db/schema';
import {
  isIsoDate,
  isUuid,
  parseMinorUnitsInput,
  parseOptionalMemo,
  parseRequiredName,
} from '@/lib/ledger/validation';

export interface SubscriptionInput {
  providerUrl: string | null;
  reminderDaysBefore: number;
  autoRenew: boolean;
  notes: string | null;
}

export interface UpsertRecurringRuleInput {
  name: string;
  kind: RecurringKind;
  accountId: string;
  toAccountId: string | null;
  amountCents: number; // positive minor units
  payeeName: string | null;
  categoryId: string | null;
  splits?: Array<{
    categoryId: string | null;
    amountCents: number; // signed minor units
    memo?: string | null;
  }>;
  memo: string | null;
  frequency: RecurrenceFrequency;
  interval: number;
  startDate: string;
  nextDueDate: string;
  endDate: string | null;
  autoPost: boolean;
  status: RecurringStatus;
  subscription: SubscriptionInput | null;
}

export function isRecurringKind(value: unknown): value is RecurringKind {
  return typeof value === 'string' && (RECURRING_KINDS as readonly string[]).includes(value);
}

export function isRecurrenceFrequency(value: unknown): value is RecurrenceFrequency {
  return typeof value === 'string' && (RECURRENCE_FREQUENCIES as readonly string[]).includes(value);
}

export function isRecurringStatus(value: unknown): value is RecurringStatus {
  return typeof value === 'string' && (RECURRING_STATUSES as readonly string[]).includes(value);
}

function parseProviderUrl(value: unknown): { ok: true; url: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === '') {
    return { ok: true, url: null };
  }
  if (typeof value !== 'string') {
    return { ok: false, error: 'Invalid providerUrl' };
  }
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, url: null };
  if (trimmed.length > 500) {
    return { ok: false, error: 'Provider URL must be 500 characters or fewer' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Provider URL must start with http:// or https://' };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: 'Provider URL must be a valid http(s) URL' };
  }
}

export function parseRecurringRuleBody(
  body: Record<string, unknown> | null,
): { ok: true; data: UpsertRecurringRuleInput } | { ok: false; error: string } {
  if (!body) {
    return { ok: false, error: 'Invalid JSON body' };
  }

  const name = parseRequiredName(body.name, 120);
  if (!name) {
    return { ok: false, error: 'Name is required (max 120 characters)' };
  }

  if (!isRecurringKind(body.kind)) {
    return { ok: false, error: 'kind must be "expense", "income", or "transfer"' };
  }

  if (!isUuid(body.accountId)) {
    return { ok: false, error: 'Valid accountId is required' };
  }

  const amountCents = parseMinorUnitsInput(body.amountCents ?? body.amount);
  if (amountCents === null || amountCents <= 0) {
    return { ok: false, error: 'Amount must be a positive monetary value' };
  }

  if (!isRecurrenceFrequency(body.frequency)) {
    return { ok: false, error: 'Valid frequency is required' };
  }

  const rawInterval = body.interval === undefined ? 1 : Number(body.interval);
  if (!Number.isInteger(rawInterval) || rawInterval < 1 || rawInterval > 365) {
    return { ok: false, error: 'Interval must be an integer between 1 and 365' };
  }

  const rawStart = body.startDate ?? body.nextDueDate;
  const rawNext = body.nextDueDate ?? body.startDate;
  if (!isIsoDate(rawStart) || !isIsoDate(rawNext)) {
    return { ok: false, error: 'Valid ISO startDate and nextDueDate (YYYY-MM-DD) are required' };
  }

  let endDate: string | null = null;
  if (body.endDate !== undefined && body.endDate !== null && body.endDate !== '') {
    if (!isIsoDate(body.endDate)) {
      return { ok: false, error: 'Invalid endDate (expected YYYY-MM-DD)' };
    }
    if (body.endDate < rawStart) {
      return { ok: false, error: 'endDate cannot be earlier than startDate' };
    }
    endDate = body.endDate;
  }

  const autoPost = body.autoPost === true;

  const status: RecurringStatus =
    body.status === undefined ? 'active' : isRecurringStatus(body.status) ? body.status : 'active';
  if (body.status !== undefined && !isRecurringStatus(body.status)) {
    return { ok: false, error: 'status must be "active", "paused", or "cancelled"' };
  }

  const memo = parseOptionalMemo(body.memo);
  if (body.memo !== undefined && memo === undefined) {
    return { ok: false, error: 'Invalid memo' };
  }

  let toAccountId: string | null = null;
  if (body.kind === 'transfer') {
    if (!isUuid(body.toAccountId)) {
      return { ok: false, error: 'Valid toAccountId is required for transfers' };
    }
    if (body.toAccountId === body.accountId) {
      return { ok: false, error: 'Transfer source and destination accounts must be different' };
    }
    toAccountId = body.toAccountId;
  }

  let subscription: SubscriptionInput | null = null;
  if (body.subscription !== undefined && body.subscription !== null && body.subscription !== false) {
    if (body.kind === 'transfer') {
      return { ok: false, error: 'Transfers cannot be tracked as subscriptions' };
    }
    if (typeof body.subscription !== 'object') {
      return { ok: false, error: 'Invalid subscription payload' };
    }
    const sub = body.subscription as Record<string, unknown>;
    const parsedUrl = parseProviderUrl(sub.providerUrl);
    if (!parsedUrl.ok) return parsedUrl;

    const reminder =
      sub.reminderDaysBefore === undefined || sub.reminderDaysBefore === ''
        ? 7
        : Number(sub.reminderDaysBefore);
    if (!Number.isInteger(reminder) || reminder < 0 || reminder > 90) {
      return { ok: false, error: 'reminderDaysBefore must be an integer between 0 and 90' };
    }

    const autoRenew = sub.autoRenew === undefined ? true : Boolean(sub.autoRenew);
    const notes = parseOptionalMemo(sub.notes);
    if (sub.notes !== undefined && notes === undefined) {
      return { ok: false, error: 'Invalid subscription notes' };
    }

    subscription = {
      providerUrl: parsedUrl.url,
      reminderDaysBefore: reminder,
      autoRenew,
      notes: notes ?? null,
    };
  }

  if (body.kind === 'transfer') {
    return {
      ok: true,
      data: {
        name,
        kind: 'transfer',
        accountId: body.accountId,
        toAccountId,
        amountCents,
        payeeName: null,
        categoryId: null,
        memo: memo ?? null,
        frequency: body.frequency,
        interval: rawInterval,
        startDate: rawStart,
        nextDueDate: rawNext,
        endDate,
        autoPost,
        status,
        subscription: null,
      },
    };
  }

  const payeeName =
    typeof body.payeeName === 'string' && body.payeeName.trim().length > 0
      ? body.payeeName.trim().slice(0, 120)
      : null;

  let categoryId: string | null = null;
  if (body.categoryId !== undefined && body.categoryId !== null && body.categoryId !== '') {
    if (!isUuid(body.categoryId)) {
      return { ok: false, error: 'Invalid categoryId' };
    }
    categoryId = body.categoryId;
  }

  let splits:
    | Array<{ categoryId: string | null; amountCents: number; memo?: string | null }>
    | undefined;

  if (Array.isArray(body.splits) && body.splits.length > 0) {
    const sign = body.kind === 'expense' ? -1 : 1;
    splits = [];
    for (const rawSplit of body.splits) {
      if (!rawSplit || typeof rawSplit !== 'object') {
        return { ok: false, error: 'Invalid split entry' };
      }
      const s = rawSplit as Record<string, unknown>;
      let splitCatId: string | null = null;
      if (s.categoryId !== undefined && s.categoryId !== null && s.categoryId !== '') {
        if (!isUuid(s.categoryId)) {
          return { ok: false, error: 'Invalid split categoryId' };
        }
        splitCatId = s.categoryId;
      }

      let splitCents: number | null = null;
      if (typeof s.amountCents === 'number') {
        splitCents = parseMinorUnitsInput(s.amountCents);
      } else if (s.amount !== undefined) {
        const parsed = parseMinorUnitsInput(s.amount);
        if (parsed !== null) {
          splitCents = parsed < 0 ? parsed : parsed * sign;
        }
      }
      if (splitCents === null || splitCents === 0) {
        return { ok: false, error: 'Each split must have a non-zero monetary amount' };
      }

      const splitMemo = parseOptionalMemo(s.memo);
      if (s.memo !== undefined && splitMemo === undefined) {
        return { ok: false, error: 'Invalid split memo' };
      }

      splits.push({
        categoryId: splitCatId,
        amountCents: splitCents,
        memo: splitMemo ?? null,
      });
    }
  }

  return {
    ok: true,
    data: {
      name,
      kind: body.kind,
      accountId: body.accountId,
      toAccountId: null,
      amountCents,
      payeeName,
      categoryId,
      splits,
      memo: memo ?? null,
      frequency: body.frequency,
      interval: rawInterval,
      startDate: rawStart,
      nextDueDate: rawNext,
      endDate,
      autoPost,
      status,
      subscription,
    },
  };
}
