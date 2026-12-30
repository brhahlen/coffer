import {
  BookOpen,
  CalendarDays,
  LayoutDashboard,
  PiggyBank,
  Repeat,
  Vault,
} from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { DevUserSwitcher } from '@/components/dev-user-switcher';
import { LocaleToggle } from '@/components/locale-toggle';
import { SignOutButton } from '@/components/sign-out-button';
import type { AuthMode } from '@/lib/auth/config';

interface AppShellProps {
  userName: string;
  userEmail: string;
  activeWorkspaceName: string;
  authMode: AuthMode;
  children: React.ReactNode;
}

export async function AppShell({
  userName,
  userEmail,
  activeWorkspaceName,
  authMode,
  children,
}: AppShellProps) {
  const t = await getTranslations();

  const navItems = [
    { key: 'overview', href: '/', icon: LayoutDashboard, active: true },
    { key: 'ledger', href: null, icon: BookOpen, active: false },
    { key: 'calendar', href: null, icon: CalendarDays, active: false },
    { key: 'subscriptions', href: null, icon: Repeat, active: false },
    { key: 'budgets', href: null, icon: PiggyBank, active: false },
  ] as const;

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

        <div className="border-b border-slate-100 px-4 py-3">
          <div className="truncate rounded-md bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700">
            {activeWorkspaceName}
          </div>
        </div>

        <nav aria-label="Main navigation" className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            if (item.href) {
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className="flex items-center gap-2.5 rounded-md bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900"
                >
                  <Icon className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  <span>{t(`nav.${item.key}`)}</span>
                </Link>
              );
            }
            return (
              <div
                key={item.key}
                aria-disabled="true"
                className="flex items-center justify-between rounded-md px-3 py-2 text-sm text-slate-400"
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{t(`nav.${item.key}`)}</span>
                </span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-500">
                  {t('nav.soon')}
                </span>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-3 text-xs text-slate-500">
          <div className="truncate font-medium text-slate-800">{userName}</div>
          <div className="truncate">{userEmail}</div>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 backdrop-blur">
          <div className="flex items-center gap-2 md:hidden">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-700 text-white">
              <Vault className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="font-semibold tracking-tight">{t('app.name')}</span>
          </div>

          <div className="hidden text-sm text-slate-600 md:block" data-testid="active-user-banner">
            {t('auth.signedInAs', { name: userName })}
          </div>

          <div className="flex items-center gap-2">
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

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 pb-24 md:px-8 md:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile bottom navigation bar */}
      <nav
        aria-label="Mobile navigation"
        data-testid="mobile-bottom-nav"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          if (item.href) {
            return (
              <Link
                key={item.key}
                href={item.href}
                className="flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium text-emerald-700"
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="truncate">{t(`nav.${item.key}`)}</span>
              </Link>
            );
          }
          return (
            <span
              key={item.key}
              aria-disabled="true"
              className="flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] text-slate-400"
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="truncate">{t(`nav.${item.key}`)}</span>
            </span>
          );
        })}
      </nav>
    </div>
  );
}
