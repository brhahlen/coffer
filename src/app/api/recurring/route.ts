import { NextResponse, type NextRequest } from 'next/server';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { LedgerError } from '@/lib/ledger/transactions';
import { parseRecurringRuleBody } from '@/lib/recurring/parse-rule-body';
import {
  createRecurringRule,
  listRecurringRules,
  processDueAutoPostRules,
} from '@/lib/recurring/rules';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'viewer' });
  if (!auth.ok) return auth.response;

  await processDueAutoPostRules(auth.workspace.id, auth.ctx.user.id);

  const subsOnly = request.nextUrl.searchParams.get('subscriptions') === '1';
  const rules = await listRecurringRules(auth.workspace.id, { subscriptionsOnly: subsOnly });
  return NextResponse.json({ rules });
}

export async function POST(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const parsed = parseRecurringRuleBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const result = await createRecurringRule(auth.workspace.id, auth.ctx.user.id, parsed.data);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof LedgerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
