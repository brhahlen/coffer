import type { CreateTransactionInput } from './transactions';
import {
  isIsoDate,
  isUuid,
  normalizeName,
  parseMinorUnitsInput,
  parseOptionalMemo,
} from './validation';

function parseTagNames(raw: unknown): { ok: true; tagNames: string[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, tagNames: [] };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'tagNames must be an array of strings' };
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      return { ok: false, error: 'Each tag must be a string' };
    }
    const cleaned = item.trim().replace(/^#+/, '').replace(/\s+/g, ' ');
    if (!cleaned) continue;
    if (cleaned.length > 40) {
      return { ok: false, error: 'Tag name must be 40 characters or fewer' };
    }
    const norm = normalizeName(cleaned);
    if (!seen.has(norm)) {
      seen.add(norm);
      result.push(cleaned);
    }
    if (result.length > 10) {
      return { ok: false, error: 'A transaction can have at most 10 tags' };
    }
  }
  return { ok: true, tagNames: result };
}

export function parseTransactionBody(
  body: Record<string, unknown> | null,
): { ok: true; data: CreateTransactionInput } | { ok: false; error: string } {
  if (!body) {
    return { ok: false, error: 'Invalid JSON body' };
  }

  const kind = body.kind;
  if (kind !== 'expense' && kind !== 'income' && kind !== 'transfer') {
    return { ok: false, error: 'kind must be "expense", "income", or "transfer"' };
  }

  if (!isUuid(body.accountId)) {
    return { ok: false, error: 'Valid accountId is required' };
  }

  if (!isIsoDate(body.date)) {
    return { ok: false, error: 'Valid ISO date (YYYY-MM-DD) is required' };
  }

  const rawAmount = parseMinorUnitsInput(body.amountCents ?? body.amount);
  if (rawAmount === null || rawAmount <= 0) {
    return { ok: false, error: 'Amount must be a positive monetary value' };
  }

  const memo = parseOptionalMemo(body.memo);
  if (body.memo !== undefined && memo === undefined) {
    return { ok: false, error: 'Invalid memo' };
  }

  const parsedTags = parseTagNames(body.tagNames);
  if (!parsedTags.ok) {
    return parsedTags;
  }

  if (kind === 'transfer') {
    if (!isUuid(body.toAccountId)) {
      return { ok: false, error: 'Valid toAccountId is required for transfers' };
    }
    if (body.toAccountId === body.accountId) {
      return { ok: false, error: 'Transfer source and destination accounts must be different' };
    }
    return {
      ok: true,
      data: {
        kind: 'transfer',
        accountId: body.accountId,
        toAccountId: body.toAccountId,
        date: body.date,
        amountCents: rawAmount,
        memo: memo ?? null,
        tagNames: parsedTags.tagNames,
      },
    };
  }

  const payeeName =
    body.payeeName === undefined || body.payeeName === null
      ? null
      : typeof body.payeeName === 'string'
        ? body.payeeName.trim().slice(0, 120) || null
        : undefined;
  if (payeeName === undefined) {
    return { ok: false, error: 'Invalid payeeName' };
  }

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
    const sign = kind === 'expense' ? -1 : 1;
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

      // Accept explicit signed amountCents OR positive amount string scaled by transaction sign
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
      kind,
      accountId: body.accountId,
      date: body.date,
      amountCents: rawAmount,
      payeeName,
      memo: memo ?? null,
      categoryId,
      splits,
      tagNames: parsedTags.tagNames,
    },
  };
}
