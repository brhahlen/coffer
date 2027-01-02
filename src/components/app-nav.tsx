'use client';

import {
  BookOpen,
  CalendarDays,
  FolderKanban,
  Landmark,
  LayoutDashboard,
  MoreHorizontal,
  PiggyBank,
  Repeat,
  Tags,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

const DESKTOP_NAV_ITEMS = [
  { key: 'overview', href: '/', icon: LayoutDashboard },
  { key: 'ledger', href: '/ledger', icon: BookOpen },
  { key: 'calendar', href: '/calendar', icon: CalendarDays },
  { key: 'subscriptions', href: '/subscriptions', icon: Repeat },
  { key: 'budgets', href: '/budgets', icon: PiggyBank },
  { key: 'accounts', href: '/accounts', icon: Landmark },
  { key: 'categories', href: '/organize', icon: Tags },
  { key: 'workspaces', href: '/books', icon: FolderKanban },
] as const;

const MOBILE_PRIMARY_ITEMS = [
  { key: 'overview', href: '/', icon: LayoutDashboard },
  { key: 'ledger', href: '/ledger', icon: BookOpen },
  { key: 'calendar', href: '/calendar', icon: CalendarDays },
  { key: 'subscriptions', href: '/subscriptions', icon: Repeat },
] as const;

const MOBILE_MANAGE_ITEMS = [
  { key: 'budgets', href: '/budgets', icon: PiggyBank },
  { key: 'accounts', href: '/accounts', icon: Landmark },
  { key: 'categories', href: '/organize', icon: Tags },
  { key: 'workspaces', href: '/books', icon: FolderKanban },
] as const;

function isCurrent(pathname: string, href: string): boolean {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

export function DesktopTopNav() {
  const pathname = usePathname();
  const t = useTranslations('nav');

  return (
    <nav aria-label="Main navigation" className="hidden items-center gap-0.5 lg:gap-1 md:flex">
      {DESKTOP_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = isCurrent(pathname, item.href);
        return (
          <Link
            key={item.key}
            href={item.href}
            data-testid={`desktop-nav-${item.key}`}
            className={
              active
                ? 'inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-1.5 text-sm font-medium text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300 lg:px-2.5'
                : 'inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 lg:px-2.5'
            }
          >
            <Icon
              className={
                active
                  ? 'h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400'
                  : 'h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500'
              }
              aria-hidden="true"
            />
            <span className="whitespace-nowrap">{t(item.key)}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const t = useTranslations('nav');
  const [manageOpen, setManageOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const isManageActive = MOBILE_MANAGE_ITEMS.some((item) => isCurrent(pathname, item.href));

  useEffect(() => {
    if (!manageOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setManageOpen(false);
    }
    function onPointerDown(e: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setManageOpen(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [manageOpen]);

  return (
    <div ref={menuRef} className="md:hidden">
      {manageOpen && (
        <div
          data-testid="mobile-manage-menu"
          role="menu"
          aria-label={t('manageSection')}
          className="fixed right-3 bottom-16 z-30 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
        >
          {MOBILE_MANAGE_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isCurrent(pathname, item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                role="menuitem"
                data-testid={`mobile-manage-${item.key}`}
                onClick={() => setManageOpen(false)}
                className={
                  active
                    ? 'flex items-center gap-2.5 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t(item.key)}</span>
              </Link>
            );
          })}
        </div>
      )}

      <nav
        aria-label="Mobile navigation"
        data-testid="mobile-bottom-nav"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-slate-800 dark:bg-slate-900"
      >
        {MOBILE_PRIMARY_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isCurrent(pathname, item.href);
          return (
            <Link
              key={item.key}
              href={item.href}
              data-testid={`mobile-nav-${item.key}`}
              onClick={() => setManageOpen(false)}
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

        <button
          type="button"
          aria-expanded={manageOpen}
          aria-haspopup="menu"
          data-testid="mobile-nav-manage"
          onClick={() => setManageOpen((v) => !v)}
          className={
            isManageActive || manageOpen
              ? 'flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 cursor-pointer'
              : 'flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] text-slate-500 dark:text-slate-400 cursor-pointer'
          }
        >
          <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
          <span className="max-w-full truncate px-1">{t('manageSection')}</span>
        </button>
      </nav>
    </div>
  );
}
