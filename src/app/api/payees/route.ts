import { and, asc, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { categories, payees } from '@/db/schema';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { isUuid, normalizeName, parseRequiredName } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireWorkspaceContext({ minRole: 'viewer' });
  if (!auth.ok) return auth.response;

  const rows = await getDb()
    .select()
    .from(payees)
    .where(eq(payees.workspaceId, auth.workspace.id))
    .orderBy(asc(payees.name));

  return NextResponse.json({ payees: rows });
}

export async function POST(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const name = parseRequiredName(body.name, 120);
  if (!name) {
    return NextResponse.json({ error: 'Payee name is required' }, { status: 400 });
  }

  let defaultCategoryId: string | null = null;
  if (body.defaultCategoryId !== undefined && body.defaultCategoryId !== null && body.defaultCategoryId !== '') {
    if (!isUuid(body.defaultCategoryId)) {
      return NextResponse.json({ error: 'Invalid defaultCategoryId' }, { status: 400 });
    }
    const [cat] = await getDb()
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(eq(categories.id, body.defaultCategoryId), eq(categories.workspaceId, auth.workspace.id)),
      )
      .limit(1);
    if (!cat) {
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }
    defaultCategoryId = cat.id;
  }

  const normalizedName = normalizeName(name);
  const [created] = await getDb()
    .insert(payees)
    .values({
      workspaceId: auth.workspace.id,
      name,
      normalizedName,
      defaultCategoryId,
    })
    .onConflictDoUpdate({
      target: [payees.workspaceId, payees.normalizedName],
      set: {
        name,
        defaultCategoryId,
        updatedAt: new Date(),
      },
    })
    .returning();

  return NextResponse.json({ payee: created }, { status: 201 });
}
