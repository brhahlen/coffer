import { asc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { WorkspacesManager } from '@/components/workspaces-manager';
import { getDb } from '@/db';
import { users, workspaceMembers } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

export default async function WorkspacesPage() {
  const ctx = await getCurrentUser();
  if (!ctx || !ctx.activeWorkspace) {
    redirect('/login');
  }

  const members = await getDb()
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(workspaceMembers.userId, users.id))
    .where(eq(workspaceMembers.workspaceId, ctx.activeWorkspace.id))
    .orderBy(asc(users.name));

  return (
    <WorkspacesManager
      key={ctx.activeWorkspace.id}
      currentUserId={ctx.user.id}
      workspaces={ctx.workspaces.map((w) => ({
        id: w.id,
        name: w.name,
        type: w.type,
        currency: w.currency,
        role: w.role,
      }))}
      activeWorkspace={{
        id: ctx.activeWorkspace.id,
        name: ctx.activeWorkspace.name,
        type: ctx.activeWorkspace.type,
        currency: ctx.activeWorkspace.currency,
        role: ctx.activeWorkspace.role,
      }}
      members={members}
    />
  );
}
