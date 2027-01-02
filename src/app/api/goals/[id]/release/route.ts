import { NextResponse, type NextRequest } from 'next/server';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { parseReleaseGoalBody } from '@/lib/budgets/parse-body';
import { releaseSavingsGoal } from '@/lib/budgets/service';
import { LedgerError } from '@/lib/ledger/transactions';
import { isUuid } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Invalid goal id' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const parsed = parseReleaseGoalBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const result = await releaseSavingsGoal(
      auth.workspace.id,
      auth.ctx.user.id,
      id,
      parsed.data,
    );
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof LedgerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
