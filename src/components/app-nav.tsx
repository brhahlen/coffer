'use client';

import {
  BookOpen,
  FolderKanban,
  Landmark,
  LayoutDashboard,
  Tags,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

const NAV_ITEMS = [
  { key: 'overview', href: '/', icon: LayoutDashboard },
  { key: 'ledger', href: '/ledger', icon: BookOpen },
  { key: 'accounts', href: '/accounts', icon: Landmark },
  { key: 'categories', href: '/categories', icon: Tags },
  { key: 'workspaces', href: '/workspaces', icon: FolderKanban },
] as const;

function isCurrent(pathname: string, href: string): boolean {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

export function DesktopTopNav() {
  const pathname = usePathname();
  const t = useTranslations('nav');

  return (
    <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = isCurrent(pathname, item.href);
        return (
          <Link
            key={item.key}
            href={item.href}
            className={
              active
                ? 'inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
            }
          >
            <Icon
              className={
                active
                  ? 'h-4 w-4 text-emerald-700 dark:text-emerald-400'
                  : 'h-4 w-4 text-slate-400 dark:text-slate-500'
              }
              aria-hidden="true"
            />
            <span>{t(item.key)}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const t = useTranslations('nav');

  return (
    <nav
      aria-label="Mobile navigation"
      data-testid="mobile-bottom-nav"
      className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-slate-800 dark:bg-slate-900 md:hidden"
    >
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = isCurrent(pathname, item.href);
        return (
          <Link
            key={item.key}
            href={item.href}
            className={
              active
                ? 'flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400'
                : 'flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] text-slate-500 dark:text-slate-400'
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
