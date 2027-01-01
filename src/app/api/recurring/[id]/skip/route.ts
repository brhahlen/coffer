import { NextResponse, type NextRequest } from 'next/server';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { LedgerError } from '@/lib/ledger/transactions';
import { isIsoDate, isUuid } from '@/lib/ledger/validation';
import { skipRecurringOccurrence } from '@/lib/recurring/rules';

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
  let expectedNextDueDate: string | undefined;

  if (
    body &&
    typeof body === 'object' &&
    body.expectedNextDueDate !== undefined &&
    body.expectedNextDueDate !== null &&
    body.expectedNextDueDate !== ''
  ) {
    if (!isIsoDate(body.expectedNextDueDate)) {
      return NextResponse.json({ error: 'Invalid expectedNextDueDate' }, { status: 400 });
    }
    expectedNextDueDate = body.expectedNextDueDate;
  }

  try {
    const result = await skipRecurringOccurrence(auth.workspace.id, id, expectedNextDueDate);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof LedgerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
