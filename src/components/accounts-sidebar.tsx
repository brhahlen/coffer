'use client';

import { Landmark, Plus, Wallet } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Suspense } from 'react';
import type { AccountType } from '@/db/schema';
import { formatCents, type SupportedLocale } from '@/lib/money';

export interface SidebarAccountItem {
  id: string;
  name: string;
  type: AccountType;
  currency: string;
  currentBalanceCents: number;
}

interface AccountsSidebarProps {
  accounts: SidebarAccountItem[];
  workspaceCurrency: string;
  locale: SupportedLocale;
}

function AccountsSidebarInner({ accounts, workspaceCurrency, locale }: AccountsSidebarProps) {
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

      <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
        <Link
          href="/ledger"
          data-testid="sidebar-all-accounts"
          className={`flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs font-medium transition-colors ${
            isAllAccounts
              ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2">
            <Wallet className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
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
              return (
                <li key={acc.id}>
                  <Link
                    href={`/ledger?account=${acc.id}`}
                    data-testid={`sidebar-account-${acc.name}`}
                    className={`flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs transition-colors ${
                      active
                        ? 'bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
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
          className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('accountsSidebar.manage')}</span>
        </Link>
      </div>
    </aside>
  );
}

export function AccountsSidebar(props: AccountsSidebarProps) {
  return (
    <Suspense fallback={null}>
      <AccountsSidebarInner {...props} />
    </Suspense>
  );
}
