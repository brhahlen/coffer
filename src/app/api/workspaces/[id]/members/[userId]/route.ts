import { and, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { workspaceMembers } from '@/db/schema';
import { canDemoteOrRemoveOwner, requireWorkspaceContext } from '@/lib/auth/workspace';
import { isUuid, isWorkspaceRole } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string; userId: string }> },
) {
  const { id, userId } = await context.params;
  if (!isUuid(id) || !isUuid(userId)) {
    return NextResponse.json({ error: 'Invalid identifier' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ workspaceId: id, minRole: 'owner' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as { role?: unknown } | null;
  if (!body || !isWorkspaceRole(body.role)) {
    return NextResponse.json({ error: 'Valid role is required' }, { status: 400 });
  }

  const db = getDb();
  const members = await db
    .select({ userId: workspaceMembers.userId, role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.workspaceId, id));

  if (!members.some((m) => m.userId === userId)) {
    return NextResponse.json({ error: 'Member not found' }, { status: 404 });
  }

  if (!canDemoteOrRemoveOwner(members, userId, body.role)) {
    return NextResponse.json(
      { error: 'Workspace must keep at least one owner' },
      { status: 400 },
    );
  }

  await db
    .update(workspaceMembers)
    .set({ role: body.role })
    .where(and(eq(workspaceMembers.workspaceId, id), eq(workspaceMembers.userId, userId)));

  return NextResponse.json({ ok: true, userId, role: body.role });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string; userId: string }> },
) {
  const { id, userId } = await context.params;
  if (!isUuid(id) || !isUuid(userId)) {
    return NextResponse.json({ error: 'Invalid identifier' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ workspaceId: id, minRole: 'owner' });
  if (!auth.ok) return auth.response;

  const db = getDb();
  const members = await db
    .select({ userId: workspaceMembers.userId, role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.workspaceId, id));

  if (!members.some((m) => m.userId === userId)) {
    return NextResponse.json({ error: 'Member not found' }, { status: 404 });
  }

  if (!canDemoteOrRemoveOwner(members, userId)) {
    return NextResponse.json(
      { error: 'Cannot remove the last workspace owner' },
      { status: 400 },
    );
  }

  await db
    .delete(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, id), eq(workspaceMembers.userId, userId)));

  return NextResponse.json({ ok: true });
}
