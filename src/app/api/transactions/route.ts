import { NextResponse, type NextRequest } from 'next/server';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { parseTransactionBody } from '@/lib/ledger/parse-tx-body';
import { createTransaction, LedgerError, listTransactions } from '@/lib/ledger/transactions';
import { isIsoDate, isUuid } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'viewer' });
  if (!auth.ok) return auth.response;

  const params = request.nextUrl.searchParams;
  const accountIdParam = params.get('accountId');
  const tagIdParam = params.get('tagId') ?? params.get('tag');
  const fromParam = params.get('from');
  const toParam = params.get('to');
  const q = params.get('q');
  const limitParam = params.get('limit');

  if (accountIdParam && !isUuid(accountIdParam)) {
    return NextResponse.json({ error: 'Invalid accountId' }, { status: 400 });
  }
  if (tagIdParam && !isUuid(tagIdParam)) {
    return NextResponse.json({ error: 'Invalid tagId' }, { status: 400 });
  }
  if (fromParam && !isIsoDate(fromParam)) {
    return NextResponse.json({ error: 'Invalid from date' }, { status: 400 });
  }
  if (toParam && !isIsoDate(toParam)) {
    return NextResponse.json({ error: 'Invalid to date' }, { status: 400 });
  }

  const limit = limitParam ? Number.parseInt(limitParam, 10) : undefined;
  const items = await listTransactions({
    workspaceId: auth.workspace.id,
    accountId: accountIdParam,
    tagId: tagIdParam,
    from: fromParam,
    to: toParam,
    q,
    limit: Number.isFinite(limit) ? limit : undefined,
  });

  return NextResponse.json({ transactions: items });
}

export async function POST(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const parsed = parseTransactionBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const result = await createTransaction(auth.workspace.id, auth.ctx.user.id, parsed.data);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof LedgerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
