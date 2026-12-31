import { and, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { categories } from '@/db/schema';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { isUuid, parseRequiredName } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Invalid category id' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const db = getDb();
  const [existing] = await db
    .select()
    .from(categories)
    .where(and(eq(categories.id, id), eq(categories.workspaceId, auth.workspace.id)))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: 'Category not found' }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const updates: Partial<typeof categories.$inferInsert> = { updatedAt: new Date() };

  if (body.name !== undefined) {
    const name = parseRequiredName(body.name, 80);
    if (!name) return NextResponse.json({ error: 'Invalid category name' }, { status: 400 });
    updates.name = name;
    updates.presetKey = null;
  }

  if (body.parentId !== undefined) {
    if (body.parentId === null || body.parentId === '') {
      updates.parentId = null;
    } else if (!isUuid(body.parentId) || body.parentId === id) {
      return NextResponse.json({ error: 'Invalid parentId' }, { status: 400 });
    } else {
      const [parent] = await db
        .select()
        .from(categories)
        .where(
          and(eq(categories.id, body.parentId), eq(categories.workspaceId, auth.workspace.id)),
        )
        .limit(1);
      if (!parent || parent.kind !== existing.kind || parent.parentId !== null) {
        return NextResponse.json({ error: 'Invalid parent category' }, { status: 400 });
      }
      updates.parentId = parent.id;
    }
  }

  if (body.isArchived !== undefined) {
    if (typeof body.isArchived !== 'boolean') {
      return NextResponse.json({ error: 'Invalid isArchived flag' }, { status: 400 });
    }
    updates.isArchived = body.isArchived;
  }

  const [updated] = await db
    .update(categories)
    .set(updates)
    .where(and(eq(categories.id, id), eq(categories.workspaceId, auth.workspace.id)))
    .returning();

  return NextResponse.json({ category: updated });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Invalid category id' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const [deleted] = await getDb()
    .delete(categories)
    .where(and(eq(categories.id, id), eq(categories.workspaceId, auth.workspace.id)))
    .returning({ id: categories.id });

  if (!deleted) {
    return NextResponse.json({ error: 'Category not found' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
