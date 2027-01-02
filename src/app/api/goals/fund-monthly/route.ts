import { NextResponse, type NextRequest } from 'next/server';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { fundMonthlyVirtualGoals } from '@/lib/budgets/service';
import { isUuid } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown> | null;
  let accountId: string | null = null;
  if (body && body.accountId !== undefined && body.accountId !== null && body.accountId !== '') {
    if (!isUuid(body.accountId)) {
      return NextResponse.json({ error: 'accountId must be a valid UUID' }, { status: 400 });
    }
    accountId = body.accountId;
  }

  const result = await fundMonthlyVirtualGoals(auth.workspace.id, accountId);
  return NextResponse.json(result);
}
