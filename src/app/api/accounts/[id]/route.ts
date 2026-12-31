import { and, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { accounts } from '@/db/schema';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import {
  isAccountType,
  isIsoDate,
  isUuid,
  parseMinorUnitsInput,
  parseRequiredName,
} from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Invalid account id' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const updates: Partial<typeof accounts.$inferInsert> = { updatedAt: new Date() };

  if (body.name !== undefined) {
    const name = parseRequiredName(body.name, 80);
    if (!name) return NextResponse.json({ error: 'Invalid account name' }, { status: 400 });
    updates.name = name;
  }

  if (body.type !== undefined) {
    if (!isAccountType(body.type)) {
      return NextResponse.json({ error: 'Invalid account type' }, { status: 400 });
    }
    updates.type = body.type;
  }

  if (body.openingBalanceCents !== undefined || body.openingBalance !== undefined) {
    const cents = parseMinorUnitsInput(body.openingBalanceCents ?? body.openingBalance);
    if (cents === null) {
      return NextResponse.json({ error: 'Invalid opening balance' }, { status: 400 });
    }
    updates.openingBalanceCents = cents;
  }

  if (body.openingBalanceDate !== undefined) {
    if (!isIsoDate(body.openingBalanceDate)) {
      return NextResponse.json({ error: 'Invalid opening balance date' }, { status: 400 });
    }
    updates.openingBalanceDate = body.openingBalanceDate;
  }

  if (body.isArchived !== undefined) {
    if (typeof body.isArchived !== 'boolean') {
      return NextResponse.json({ error: 'Invalid isArchived flag' }, { status: 400 });
    }
    updates.isArchived = body.isArchived;
  }

  const [updated] = await getDb()
    .update(accounts)
    .set(updates)
    .where(and(eq(accounts.id, id), eq(accounts.workspaceId, auth.workspace.id)))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: 'Account not found' }, { status: 404 });
  }

  return NextResponse.json({ account: updated });
}
