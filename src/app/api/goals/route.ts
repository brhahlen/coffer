import { NextResponse, type NextRequest } from 'next/server';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { parseCreateGoalBody } from '@/lib/budgets/parse-body';
import { createSavingsGoal, listSavingsGoals } from '@/lib/budgets/service';
import { LedgerError } from '@/lib/ledger/transactions';
import { todayIsoDate } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'viewer' });
  if (!auth.ok) return auth.response;

  const includeArchived = request.nextUrl.searchParams.get('includeArchived') === '1';
  const goals = await listSavingsGoals(auth.workspace.id, todayIsoDate(), { includeArchived });
  return NextResponse.json({ goals });
}

export async function POST(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const parsed = parseCreateGoalBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const result = await createSavingsGoal(auth.workspace.id, parsed.data);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof LedgerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
