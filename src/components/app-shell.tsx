import { Vault } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { DesktopSidebarNav, MobileBottomNav } from '@/components/app-nav';
import { DevUserSwitcher } from '@/components/dev-user-switcher';
import { LocaleToggle } from '@/components/locale-toggle';
import { SignOutButton } from '@/components/sign-out-button';
import { WorkspaceSwitcher, type WorkspaceOption } from '@/components/workspace-switcher';
import type { AuthMode } from '@/lib/auth/config';

interface AppShellProps {
  userName: string;
  userEmail: string;
  workspaces: WorkspaceOption[];
  activeWorkspaceId: string;
  authMode: AuthMode;
  children: React.ReactNode;
}

export async function AppShell({
  userName,
  userEmail,
  workspaces,
  activeWorkspaceId,
  authMode,
  children,
}: AppShellProps) {
  const t = await getTranslations();

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 md:grid md:grid-cols-[240px_1fr]">
      {/* Desktop sidebar */}
      <aside className="hidden border-r border-slate-200 bg-white md:flex md:flex-col">
        <div className="flex h-14 items-center gap-2.5 border-b border-slate-200 px-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white">
            <Vault className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="text-base font-semibold tracking-tight">{t('app.name')}</span>
        </div>

        <div className="border-b border-slate-100 px-3 py-3">
          <WorkspaceSwitcher workspaces={workspaces} activeWorkspaceId={activeWorkspaceId} />
        </div>

        <DesktopSidebarNav />

        <div className="border-t border-slate-200 p-3 text-xs text-slate-500">
          <div className="truncate font-medium text-slate-800">{userName}</div>
          <div className="truncate">{userEmail}</div>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 backdrop-blur">
          <div className="flex min-w-0 items-center gap-2 md:hidden">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-emerald-700 text-white">
              <Vault className="h-4 w-4" aria-hidden="true" />
            </div>
            <WorkspaceSwitcher
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              compact
            />
          </div>

          <div className="hidden text-sm text-slate-600 md:block" data-testid="active-user-banner">
            {t('auth.signedInAs', { name: userName })}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {authMode === 'dev' && (
              <div className="flex items-center gap-1.5">
                <span className="hidden rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 lg:inline">
                  {t('auth.devModeBadge')}
                </span>
                <DevUserSwitcher currentEmail={userEmail} />
              </div>
            )}
            <LocaleToggle />
            <SignOutButton />
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 md:px-8 md:pb-8">
          {children}
        </main>
      </div>

      <MobileBottomNav />
    </div>
  );
}
