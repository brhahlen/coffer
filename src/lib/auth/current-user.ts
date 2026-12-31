import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { getDb } from '@/db';
import {
  users,
  workspaceMembers,
  workspaces,
  type User,
  type Workspace,
  type WorkspaceRole,
} from '@/db/schema';
import { SESSION_COOKIE_NAME, verifySessionToken } from './session';
import { sortWorkspaces, WORKSPACE_COOKIE_NAME } from './workspace';

export type WorkspaceWithRole = Workspace & { role: WorkspaceRole };

export interface AuthenticatedContext {
  user: User;
  displayName: string;
  workspaces: WorkspaceWithRole[];
  activeWorkspace: WorkspaceWithRole | null;
}

export async function getCurrentUser(): Promise<AuthenticatedContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }

  const session = await verifySessionToken(token);
  if (!session) {
    return null;
  }

  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
  if (!user) {
    return null;
  }

  const rows = await db
    .select({
      workspace: workspaces,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(eq(workspaceMembers.userId, user.id));

  const userWorkspaces = sortWorkspaces(
    rows.map((row) => ({ ...row.workspace, role: row.role })),
  );

  const selectedId = cookieStore.get(WORKSPACE_COOKIE_NAME)?.value;
  const activeWorkspace =
    (selectedId ? userWorkspaces.find((ws) => ws.id === selectedId) : undefined) ??
    userWorkspaces[0] ??
    null;

  return {
    user,
    displayName: user.preferredName?.trim() || user.name,
    workspaces: userWorkspaces,
    activeWorkspace,
  };
}
