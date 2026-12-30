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

  const primaryWorkspace = ctx.workspaces[0]?.name ?? 'Personal';

  return (
    <AppShell
      userName={ctx.user.name}
      userEmail={ctx.user.email}
      activeWorkspaceName={primaryWorkspace}
      authMode={getAuthMode()}
    >
      {children}
    </AppShell>
  );
}
