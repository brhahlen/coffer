import { and, asc, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { categories } from '@/db/schema';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { isCategoryKind, isUuid, parseRequiredName } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'viewer' });
  if (!auth.ok) return auth.response;

  const includeArchived = request.nextUrl.searchParams.get('includeArchived') === 'true';
  const whereClause = includeArchived
    ? eq(categories.workspaceId, auth.workspace.id)
    : and(eq(categories.workspaceId, auth.workspace.id), eq(categories.isArchived, false));

  const rows = await getDb()
    .select()
    .from(categories)
    .where(whereClause)
    .orderBy(asc(categories.kind), asc(categories.sortOrder), asc(categories.name));

  return NextResponse.json({ categories: rows });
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
    return NextResponse.json({ error: 'Category name is required' }, { status: 400 });
  }

  const kind = body.kind ?? 'expense';
  if (!isCategoryKind(kind)) {
    return NextResponse.json({ error: 'Invalid category kind' }, { status: 400 });
  }

  let parentId: string | null = null;
  if (body.parentId !== undefined && body.parentId !== null && body.parentId !== '') {
    if (!isUuid(body.parentId)) {
      return NextResponse.json({ error: 'Invalid parentId' }, { status: 400 });
    }
    const [parent] = await getDb()
      .select()
      .from(categories)
      .where(
        and(eq(categories.id, body.parentId), eq(categories.workspaceId, auth.workspace.id)),
      )
      .limit(1);
    if (!parent) {
      return NextResponse.json({ error: 'Parent category not found' }, { status: 404 });
    }
    if (parent.kind !== kind) {
      return NextResponse.json({ error: 'Parent category kind must match' }, { status: 400 });
    }
    if (parent.parentId !== null) {
      return NextResponse.json({ error: 'Categories support up to two levels' }, { status: 400 });
    }
    parentId = parent.id;
  }

  const [created] = await getDb()
    .insert(categories)
    .values({
      workspaceId: auth.workspace.id,
      parentId,
      name,
      kind,
    })
    .returning();

  return NextResponse.json({ category: created }, { status: 201 });
}
