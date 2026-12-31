import { and, eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { tags } from '@/db/schema';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { isUuid } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Invalid tag id' }, { status: 400 });
  }

  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const [deleted] = await getDb()
    .delete(tags)
    .where(and(eq(tags.id, id), eq(tags.workspaceId, auth.workspace.id)))
    .returning({ id: tags.id });

  if (!deleted) {
    return NextResponse.json({ error: 'Tag not found' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
