import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { getDb } from '@/db';
import { users, workspaceMembers, workspaces, type User, type Workspace } from '@/db/schema';
import { SESSION_COOKIE_NAME, verifySessionToken } from './session';

export interface AuthenticatedContext {
  user: User;
  workspaces: Array<Workspace & { role: 'owner' | 'editor' | 'viewer' }>;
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

  return {
    user,
    workspaces: rows.map((row) => ({ ...row.workspace, role: row.role })),
  };
}
