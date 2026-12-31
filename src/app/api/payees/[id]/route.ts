import { and, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { categories, payees } from '@/db/schema';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { isUuid, normalizeName, parseRequiredName } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Invalid payee id' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const db = getDb();
  const updates: Partial<typeof payees.$inferInsert> = { updatedAt: new Date() };

  if (body.name !== undefined) {
    const name = parseRequiredName(body.name, 120);
    if (!name) return NextResponse.json({ error: 'Invalid payee name' }, { status: 400 });
    updates.name = name;
    updates.normalizedName = normalizeName(name);
  }

  if (body.defaultCategoryId !== undefined) {
    if (body.defaultCategoryId === null || body.defaultCategoryId === '') {
      updates.defaultCategoryId = null;
    } else if (!isUuid(body.defaultCategoryId)) {
      return NextResponse.json({ error: 'Invalid defaultCategoryId' }, { status: 400 });
    } else {
      const [cat] = await db
        .select({ id: categories.id })
        .from(categories)
        .where(
          and(eq(categories.id, body.defaultCategoryId), eq(categories.workspaceId, auth.workspace.id)),
        )
        .limit(1);
      if (!cat) return NextResponse.json({ error: 'Category not found' }, { status: 404 });
      updates.defaultCategoryId = cat.id;
    }
  }

  try {
    const [updated] = await db
      .update(payees)
      .set(updates)
      .where(and(eq(payees.id, id), eq(payees.workspaceId, auth.workspace.id)))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: 'Payee not found' }, { status: 404 });
    }
    return NextResponse.json({ payee: updated });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === '23505') {
      return NextResponse.json({ error: 'A payee with that name already exists' }, { status: 409 });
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
    return NextResponse.json({ error: 'Invalid payee id' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const [deleted] = await getDb()
    .delete(payees)
    .where(and(eq(payees.id, id), eq(payees.workspaceId, auth.workspace.id)))
    .returning({ id: payees.id });

  if (!deleted) {
    return NextResponse.json({ error: 'Payee not found' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
