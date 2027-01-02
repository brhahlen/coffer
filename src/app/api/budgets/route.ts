import { NextResponse, type NextRequest } from 'next/server';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { currentYearMonth, isYearMonth } from '@/lib/budgets/engine';
import { parseUpsertBudgetBody } from '@/lib/budgets/parse-body';
import { getBudgetMonthSnapshot, upsertBudget } from '@/lib/budgets/service';
import { LedgerError } from '@/lib/ledger/transactions';
import { todayIsoDate } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'viewer' });
  if (!auth.ok) return auth.response;

  const rawMonth = request.nextUrl.searchParams.get('month');
  const month = rawMonth ?? currentYearMonth(todayIsoDate());
  if (!isYearMonth(month)) {
    return NextResponse.json({ error: 'month must be formatted YYYY-MM' }, { status: 400 });
  }

  const snapshot = await getBudgetMonthSnapshot(
    auth.workspace.id,
    month,
    auth.workspace.currency,
  );
  return NextResponse.json(snapshot);
}

export async function POST(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const parsed = parseUpsertBudgetBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const result = await upsertBudget(auth.workspace.id, parsed.data);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof LedgerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
