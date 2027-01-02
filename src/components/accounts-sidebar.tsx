'use client';

import { Landmark, PanelLeft, Plus, Wallet, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AccountType } from '@/db/schema';
import { formatCents, type SupportedLocale } from '@/lib/money';

export interface SidebarAccountItem {
  id: string;
  name: string;
  type: AccountType;
  currency: string;
  currentBalanceCents: number;
  earmarkedGoalsCents?: number;
  freeBalanceCents?: number;
}

interface AccountsSidebarProps {
  accounts: SidebarAccountItem[];
  workspaceCurrency: string;
  locale: SupportedLocale;
}

function AccountsListContent({
  accounts,
  workspaceCurrency,
  locale,
  onNavigate,
}: AccountsSidebarProps & { onNavigate?: () => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const t = useTranslations();

  const activeAccountId = pathname === '/ledger' ? searchParams.get('account') : null;
  const isAllAccounts = pathname === '/ledger' && !activeAccountId;

  const totalBalanceCents = accounts.reduce(
    (sum, acc) => (acc.currency === workspaceCurrency ? sum + acc.currentBalanceCents : sum),
    0,
  );

  return (
    <>
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
        <Link
          href="/ledger"
          onClick={onNavigate}
          data-testid="sidebar-all-accounts"
          className={`flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs font-medium transition-colors ${
            isAllAccounts
              ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2">
            <Wallet
              className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400"
              aria-hidden="true"
            />
            <span className="truncate">{t('accountsSidebar.allAccounts')}</span>
          </span>
          <span className="shrink-0 font-semibold tabular-nums">
            {formatCents(totalBalanceCents, locale, workspaceCurrency)}
          </span>
        </Link>

        {accounts.length === 0 ? (
          <p className="px-2.5 py-3 text-xs text-slate-500 dark:text-slate-400">
            {t('accountsSidebar.empty')}
          </p>
        ) : (
          <ul className="space-y-0.5 pt-1" data-testid="sidebar-accounts-list">
            {accounts.map((acc) => {
              const active = activeAccountId === acc.id;
              const earmarked = acc.earmarkedGoalsCents ?? 0;
              const freeCents = acc.freeBalanceCents ?? acc.currentBalanceCents;
              return (
                <li key={acc.id}>
                  <Link
                    href={`/ledger?account=${acc.id}`}
                    onClick={onNavigate}
                    data-testid={`sidebar-account-${acc.name}`}
                    className={`block rounded-md px-2.5 py-2 text-xs transition-colors ${
                      active
                        ? 'bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{acc.name}</span>
                        <span className="block truncate text-[10px] text-slate-500 dark:text-slate-400">
                          {t(`accounts.types.${acc.type}`)}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 font-semibold tabular-nums ${
                          acc.currentBalanceCents < 0
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {formatCents(acc.currentBalanceCents, locale, acc.currency)}
                      </span>
                    </div>
                    {earmarked > 0 && (
                      <div
                        data-testid={`sidebar-account-free-${acc.name}`}
                        className="mt-1 flex items-center justify-between gap-2 border-t border-slate-100 pt-1 text-[10px] font-normal dark:border-slate-800"
                      >
                        <span
                          className={
                            freeCents < 0
                              ? 'font-medium text-rose-700 dark:text-rose-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {t('accountsSidebar.freeBalance', {
                            amount: formatCents(freeCents, locale, acc.currency),
                          })}
                        </span>
                        <span className="tabular-nums text-slate-500 dark:text-slate-400">
                          {t('accountsSidebar.inGoals', {
                            amount: formatCents(earmarked, locale, acc.currency),
                          })}
                        </span>
                      </div>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-slate-200 p-2.5 dark:border-slate-800">
        <Link
          href="/accounts"
          onClick={onNavigate}
          className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('accountsSidebar.manage')}</span>
        </Link>
      </div>
    </>
  );
}

export function AccountsSidebar(props: AccountsSidebarProps) {
  const t = useTranslations();

  return (
    <aside
      aria-label={t('accountsSidebar.title')}
      data-testid="accounts-sidebar"
      className="hidden border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 md:flex md:flex-col"
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {t('accountsSidebar.title')}
        </span>
        <Link
          href="/accounts"
          title={t('accountsSidebar.manage')}
          className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <Suspense fallback={null}>
        <AccountsListContent {...props} />
      </Suspense>
    </aside>
  );
}

export function MobileAccountsDrawerButton(props: AccountsSidebarProps) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-label={t('accountsSidebar.title')}
        aria-expanded={open}
        data-testid="mobile-accounts-drawer-trigger"
        onClick={() => setOpen(true)}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 md:hidden cursor-pointer"
      >
        <PanelLeft className="h-4 w-4" aria-hidden="true" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex bg-slate-950/50 md:hidden"
            role="dialog"
            aria-modal="true"
            aria-label={t('accountsSidebar.title')}
            onClick={() => setOpen(false)}
          >
            <div
              data-testid="mobile-accounts-drawer"
              onClick={(e) => e.stopPropagation()}
              className="flex h-dvh w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('accountsSidebar.title')}
                </span>
                <button
                  type="button"
                  aria-label={t('common.cancel')}
                  onClick={() => setOpen(false)}
                  className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <Suspense fallback={null}>
                <AccountsListContent {...props} onNavigate={() => setOpen(false)} />
              </Suspense>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
