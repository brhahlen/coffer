import { eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { workspaces } from '@/db/schema';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { isUuid, isWorkspaceType, parseRequiredName } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Invalid workspace id' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ workspaceId: id, minRole: 'owner' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const updates: { name?: string; type?: 'personal' | 'shared' | 'kids'; updatedAt: Date } = {
    updatedAt: new Date(),
  };

  if (body.name !== undefined) {
    const name = parseRequiredName(body.name, 80);
    if (!name) {
      return NextResponse.json({ error: 'Invalid workspace name' }, { status: 400 });
    }
    updates.name = name;
  }

  if (body.type !== undefined) {
    if (!isWorkspaceType(body.type)) {
      return NextResponse.json({ error: 'Invalid workspace type' }, { status: 400 });
    }
    updates.type = body.type;
  }

  const [updated] = await getDb()
    .update(workspaces)
    .set(updates)
    .where(eq(workspaces.id, id))
    .returning();

  return NextResponse.json({ workspace: { ...updated, role: auth.workspace.role } });
}
