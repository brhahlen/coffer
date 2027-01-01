import { NextResponse, type NextRequest } from 'next/server';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { LedgerError } from '@/lib/ledger/transactions';
import { isIsoDate, isUuid, parseMinorUnitsInput } from '@/lib/ledger/validation';
import { postRecurringOccurrence } from '@/lib/recurring/rules';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Invalid recurring rule id' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown> | null;
  let date: string | undefined;
  let amountCents: number | undefined;
  let expectedNextDueDate: string | undefined;

  if (body && typeof body === 'object') {
    if (body.date !== undefined && body.date !== null && body.date !== '') {
      if (!isIsoDate(body.date)) {
        return NextResponse.json({ error: 'Invalid date (expected YYYY-MM-DD)' }, { status: 400 });
      }
      date = body.date;
    }
    if (body.amountCents !== undefined || body.amount !== undefined) {
      const parsed = parseMinorUnitsInput(body.amountCents ?? body.amount);
      if (parsed === null || parsed <= 0) {
        return NextResponse.json({ error: 'Amount must be a positive monetary value' }, { status: 400 });
      }
      amountCents = parsed;
    }
    if (
      body.expectedNextDueDate !== undefined &&
      body.expectedNextDueDate !== null &&
      body.expectedNextDueDate !== ''
    ) {
      if (!isIsoDate(body.expectedNextDueDate)) {
        return NextResponse.json({ error: 'Invalid expectedNextDueDate' }, { status: 400 });
      }
      expectedNextDueDate = body.expectedNextDueDate;
    }
  }

  try {
    const result = await postRecurringOccurrence(auth.workspace.id, auth.ctx.user.id, id, {
      date,
      amountCents,
      expectedNextDueDate,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof LedgerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
