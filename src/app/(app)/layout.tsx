import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import { getAuthMode } from '@/lib/auth/config';
import { getCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getCurrentUser();
  if (!ctx) {
    redirect('/login');
  }

  const activeWorkspaceId = ctx.activeWorkspace?.id ?? '';

  return (
    <AppShell
      userName={ctx.user.name}
      userEmail={ctx.user.email}
      workspaces={ctx.workspaces.map((ws) => ({
        id: ws.id,
        name: ws.name,
        type: ws.type,
        role: ws.role,
      }))}
      activeWorkspaceId={activeWorkspaceId}
      authMode={getAuthMode()}
    >
      {children}
    </AppShell>
  );
}
