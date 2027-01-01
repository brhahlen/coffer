import { NextResponse, type NextRequest } from 'next/server';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { LedgerError } from '@/lib/ledger/transactions';
import { isUuid } from '@/lib/ledger/validation';
import { isRecurringStatus, parseRecurringRuleBody } from '@/lib/recurring/parse-rule-body';
import {
  deleteRecurringRule,
  updateRecurringRule,
  updateRecurringRuleStatus,
} from '@/lib/recurring/rules';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Invalid recurring rule id' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const keys = Object.keys(body);
  if (keys.length === 1 && keys[0] === 'status') {
    if (!isRecurringStatus(body.status)) {
      return NextResponse.json(
        { error: 'status must be "active", "paused", or "cancelled"' },
        { status: 400 },
      );
    }
    try {
      const result = await updateRecurringRuleStatus(auth.workspace.id, id, body.status);
      return NextResponse.json(result);
    } catch (err) {
      if (err instanceof LedgerError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      throw err;
    }
  }

  const parsed = parseRecurringRuleBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const result = await updateRecurringRule(auth.workspace.id, id, parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof LedgerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Invalid recurring rule id' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  try {
    const result = await deleteRecurringRule(auth.workspace.id, id);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof LedgerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
