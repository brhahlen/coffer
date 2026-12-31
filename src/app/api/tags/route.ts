import { asc, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { tags } from '@/db/schema';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { normalizeName, parseRequiredName } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireWorkspaceContext({ minRole: 'viewer' });
  if (!auth.ok) return auth.response;

  const rows = await getDb()
    .select()
    .from(tags)
    .where(eq(tags.workspaceId, auth.workspace.id))
    .orderBy(asc(tags.name));

  return NextResponse.json({ tags: rows });
}

export async function POST(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as { name?: unknown } | null;
  const raw = typeof body?.name === 'string' ? body.name.replace(/^#+/, '') : '';
  const name = parseRequiredName(raw, 40);
  if (!name) {
    return NextResponse.json({ error: 'Tag name is required (max 40 chars)' }, { status: 400 });
  }

  const normalizedName = normalizeName(name);
  const [created] = await getDb()
    .insert(tags)
    .values({
      workspaceId: auth.workspace.id,
      name,
      normalizedName,
    })
    .onConflictDoUpdate({
      target: [tags.workspaceId, tags.normalizedName],
      set: { name, updatedAt: new Date() },
    })
    .returning();

  return NextResponse.json({ tag: created }, { status: 201 });
}
