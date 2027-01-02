import { NextResponse, type NextRequest } from 'next/server';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { parsePatchBudgetBody } from '@/lib/budgets/parse-body';
import { deleteBudget, updateBudget } from '@/lib/budgets/service';
import { LedgerError } from '@/lib/ledger/transactions';
import { isUuid } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Invalid budget id' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const parsed = parsePatchBudgetBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const result = await updateBudget(auth.workspace.id, id, parsed.data);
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
    return NextResponse.json({ error: 'Invalid budget id' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  try {
    const result = await deleteBudget(auth.workspace.id, id);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof LedgerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
