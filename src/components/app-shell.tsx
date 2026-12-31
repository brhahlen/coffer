import { Vault } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import {
  AccountsSidebar,
  MobileAccountsDrawerButton,
  type SidebarAccountItem,
} from '@/components/accounts-sidebar';
import { DesktopTopNav, MobileBottomNav } from '@/components/app-nav';
import { DevUserSwitcher } from '@/components/dev-user-switcher';
import { UserMenu } from '@/components/user-menu';
import { WorkspaceSwitcher, type WorkspaceOption } from '@/components/workspace-switcher';
import type { AuthMode } from '@/lib/auth/config';
import type { SupportedLocale } from '@/lib/money';
import type { ThemeMode } from '@/lib/theme';

interface AppShellProps {
  displayName: string;
  preferredName: string | null;
  accountName: string;
  userEmail: string;
  workspaces: WorkspaceOption[];
  activeWorkspaceId: string;
  workspaceCurrency: string;
  accounts: SidebarAccountItem[];
  locale: SupportedLocale;
  theme: ThemeMode;
  authMode: AuthMode;
  children: React.ReactNode;
}

export async function AppShell({
  displayName,
  preferredName,
  accountName,
  userEmail,
  workspaces,
  activeWorkspaceId,
  workspaceCurrency,
  accounts,
  locale,
  theme,
  authMode,
  children,
}: AppShellProps) {
  const t = await getTranslations();

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 text-slate-900 dark:bg-[#090d16] dark:text-slate-100">
      {/* Unified sticky top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex min-w-0 items-center gap-2.5 md:gap-3">
          <MobileAccountsDrawerButton
            accounts={accounts}
            workspaceCurrency={workspaceCurrency}
            locale={locale}
          />

          <Link href="/" className="hidden shrink-0 items-center gap-2 md:flex">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white">
              <Vault className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="text-base font-semibold tracking-tight">{t('app.name')}</span>
          </Link>

          <div className="w-40 sm:w-48">
            <WorkspaceSwitcher
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              compact
            />
          </div>

          <DesktopTopNav />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {authMode === 'dev' && (
            <div className="flex items-center gap-1.5">
              <span className="hidden rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 xl:inline dark:bg-amber-950 dark:text-amber-300">
                {t('auth.devModeBadge')}
              </span>
              <DevUserSwitcher currentEmail={userEmail} />
            </div>
          )}
          <UserMenu
            displayName={displayName}
            preferredName={preferredName}
            accountName={accountName}
            userEmail={userEmail}
            initialTheme={theme}
          />
        </div>
      </header>

      {/* Body: desktop Accounts rail + wider main content */}
      <div className="flex flex-1 md:grid md:grid-cols-[260px_1fr]">
        <AccountsSidebar
          accounts={accounts}
          workspaceCurrency={workspaceCurrency}
          locale={locale}
        />

        <main className="mx-auto w-full max-w-screen-2xl min-w-0 flex-1 px-4 py-6 pb-24 md:px-8 md:pb-8">
          {children}
        </main>
      </div>

      <MobileBottomNav />
    </div>
  );
}
