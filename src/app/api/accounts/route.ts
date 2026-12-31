import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { accounts } from '@/db/schema';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { listAccountsWithBalances } from '@/lib/ledger/transactions';
import {
  isAccountType,
  isIsoDate,
  parseCurrency,
  parseMinorUnitsInput,
  parseRequiredName,
  todayIsoDate,
} from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'viewer' });
  if (!auth.ok) return auth.response;

  const includeArchived = request.nextUrl.searchParams.get('includeArchived') === 'true';
  const rows = await listAccountsWithBalances(auth.workspace.id, includeArchived);
  return NextResponse.json({ accounts: rows });
}

export async function POST(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const name = parseRequiredName(body.name, 80);
  if (!name) {
    return NextResponse.json({ error: 'Account name is required' }, { status: 400 });
  }

  const type = body.type ?? 'checking';
  if (!isAccountType(type)) {
    return NextResponse.json({ error: 'Invalid account type' }, { status: 400 });
  }

  const currency =
    body.currency === undefined ? auth.workspace.currency : parseCurrency(body.currency);
  if (!currency) {
    return NextResponse.json({ error: 'Invalid currency' }, { status: 400 });
  }

  const openingBalanceCents =
    body.openingBalance === undefined && body.openingBalanceCents === undefined
      ? 0
      : parseMinorUnitsInput(body.openingBalanceCents ?? body.openingBalance);
  if (openingBalanceCents === null) {
    return NextResponse.json({ error: 'Invalid opening balance' }, { status: 400 });
  }

  const openingBalanceDate =
    body.openingBalanceDate === undefined ? todayIsoDate() : body.openingBalanceDate;
  if (!isIsoDate(openingBalanceDate)) {
    return NextResponse.json({ error: 'Invalid opening balance date' }, { status: 400 });
  }

  const [created] = await getDb()
    .insert(accounts)
    .values({
      workspaceId: auth.workspace.id,
      name,
      type,
      currency,
      openingBalanceCents,
      openingBalanceDate,
    })
    .returning();

  return NextResponse.json(
    { account: { ...created, currentBalanceCents: created.openingBalanceCents } },
    { status: 201 },
  );
}
