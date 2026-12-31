import { NextResponse } from 'next/server';
import type { Workspace, WorkspaceRole } from '@/db/schema';
import { isSecureCookie } from './config';
import { getCurrentUser, type AuthenticatedContext, type WorkspaceWithRole } from './current-user';

export const WORKSPACE_COOKIE_NAME = 'coffer_workspace';
const WORKSPACE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

const ROLE_RANK: Record<WorkspaceRole, number> = {
  viewer: 1,
  editor: 2,
  owner: 3,
};

export function hasWorkspaceRole(actual: WorkspaceRole, required: WorkspaceRole): boolean {
  return ROLE_RANK[actual] >= ROLE_RANK[required];
}

export function canDemoteOrRemoveOwner(
  members: ReadonlyArray<{ userId: string; role: WorkspaceRole }>,
  targetUserId: string,
  nextRole?: WorkspaceRole,
): boolean {
  const target = members.find((m) => m.userId === targetUserId);
  if (!target || target.role !== 'owner') {
    return true;
  }
  if (nextRole === 'owner') {
    return true;
  }
  const ownerCount = members.filter((m) => m.role === 'owner').length;
  return ownerCount > 1;
}

export function setActiveWorkspaceCookie(response: NextResponse, workspaceId: string): void {
  response.cookies.set(WORKSPACE_COOKIE_NAME, workspaceId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureCookie(),
    path: '/',
    maxAge: WORKSPACE_COOKIE_MAX_AGE,
  });
}

export function sortWorkspaces<T extends Pick<Workspace, 'type' | 'createdAt' | 'name'>>(
  list: T[],
): T[] {
  const typeOrder: Record<Workspace['type'], number> = { personal: 0, shared: 1, kids: 2 };
  return [...list].sort((a, b) => {
    const byType = typeOrder[a.type] - typeOrder[b.type];
    if (byType !== 0) return byType;
    const byDate = a.createdAt.getTime() - b.createdAt.getTime();
    if (byDate !== 0) return byDate;
    return a.name.localeCompare(b.name);
  });
}

export type WorkspaceAuthResult =
  | {
      ok: true;
      ctx: AuthenticatedContext & { activeWorkspace: WorkspaceWithRole };
      workspace: WorkspaceWithRole;
    }
  | { ok: false; response: NextResponse };

export async function requireWorkspaceContext(options?: {
  workspaceId?: string | null;
  minRole?: WorkspaceRole;
}): Promise<WorkspaceAuthResult> {
  const ctx = await getCurrentUser();
  if (!ctx) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  const target = options?.workspaceId
    ? ctx.workspaces.find((w) => w.id === options.workspaceId) ?? null
    : ctx.activeWorkspace;

  if (!target) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Workspace not found' }, { status: 404 }),
    };
  }

  const minRole = options?.minRole ?? 'viewer';
  if (!hasWorkspaceRole(target.role, minRole)) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }

  return {
    ok: true,
    ctx: { ...ctx, activeWorkspace: target },
    workspace: target,
  };
}
