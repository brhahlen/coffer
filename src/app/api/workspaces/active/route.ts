import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth/current-user';
import { setActiveWorkspaceCookie } from '@/lib/auth/workspace';
import { isUuid } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const ctx = await getCurrentUser();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { workspaceId?: unknown } | null;
  if (!body || !isUuid(body.workspaceId)) {
    return NextResponse.json({ error: 'Valid workspaceId is required' }, { status: 400 });
  }

  const membership = ctx.workspaces.find((w) => w.id === body.workspaceId);
  if (!membership) {
    return NextResponse.json({ error: 'Workspace not found' }, { status: 404 });
  }

  const response = NextResponse.json({ ok: true, workspace: membership });
  setActiveWorkspaceCookie(response, membership.id);
  return response;
}
