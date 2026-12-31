'use client';

import {
  BookOpen,
  CalendarDays,
  FolderKanban,
  Landmark,
  LayoutDashboard,
  PiggyBank,
  Repeat,
  Tags,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

const PRIMARY_ITEMS = [
  { key: 'overview', href: '/', icon: LayoutDashboard },
  { key: 'ledger', href: '/ledger', icon: BookOpen },
  { key: 'calendar', href: null, icon: CalendarDays },
  { key: 'subscriptions', href: null, icon: Repeat },
  { key: 'budgets', href: null, icon: PiggyBank },
] as const;

const MANAGE_ITEMS = [
  { key: 'accounts', href: '/accounts', icon: Landmark },
  { key: 'categories', href: '/categories', icon: Tags },
  { key: 'workspaces', href: '/workspaces', icon: FolderKanban },
] as const;

function isCurrent(pathname: string, href: string): boolean {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

export function DesktopSidebarNav() {
  const pathname = usePathname();
  const t = useTranslations('nav');

  return (
    <nav aria-label="Main navigation" className="flex-1 space-y-5 p-3">
      <div className="space-y-1">
        {PRIMARY_ITEMS.map((item) => {
          const Icon = item.icon;
          if (item.href) {
            const active = isCurrent(pathname, item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                className={
                  active
                    ? 'flex items-center gap-2.5 rounded-md bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900'
                    : 'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100'
                }
              >
                <Icon
                  className={active ? 'h-4 w-4 text-emerald-700' : 'h-4 w-4 text-slate-500'}
                  aria-hidden="true"
                />
                <span>{t(item.key)}</span>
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
                <span>{t(item.key)}</span>
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-500">
                {t('soon')}
              </span>
            </div>
          );
        })}
      </div>

      <div className="space-y-1">
        <div className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t('manageSection')}
        </div>
        {MANAGE_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isCurrent(pathname, item.href);
          return (
            <Link
              key={item.key}
              href={item.href}
              className={
                active
                  ? 'flex items-center gap-2.5 rounded-md bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900'
                  : 'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100'
              }
            >
              <Icon
                className={active ? 'h-4 w-4 text-emerald-700' : 'h-4 w-4 text-slate-500'}
                aria-hidden="true"
              />
              <span>{t(item.key)}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const t = useTranslations('nav');

  const mobileTabs = [
    { key: 'overview', href: '/', icon: LayoutDashboard },
    { key: 'ledger', href: '/ledger', icon: BookOpen },
    { key: 'accounts', href: '/accounts', icon: Landmark },
    { key: 'categories', href: '/categories', icon: Tags },
    { key: 'workspaces', href: '/workspaces', icon: FolderKanban },
  ] as const;

  return (
    <nav
      aria-label="Mobile navigation"
      data-testid="mobile-bottom-nav"
      className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {mobileTabs.map((item) => {
        const Icon = item.icon;
        const active = isCurrent(pathname, item.href);
        return (
          <Link
            key={item.key}
            href={item.href}
            className={
              active
                ? 'flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium text-emerald-700'
                : 'flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] text-slate-500'
            }
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
            <span className="max-w-full truncate px-1">{t(item.key)}</span>
          </Link>
        );
      })}
    </nav>
  );
}
