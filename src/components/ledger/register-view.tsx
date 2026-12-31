'use client';

import { ArrowLeftRight, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import {
  TransactionForm,
  type FormAccountOption,
  type FormCategoryOption,
  type FormPayeeOption,
} from '@/components/ledger/transaction-form';
import { Button } from '@/components/ui/button';
import type { TransactionListItem } from '@/lib/ledger/transactions';
import { formatCents, type SupportedLocale } from '@/lib/money';

interface AccountSummary extends FormAccountOption {
  currentBalanceCents: number;
}

interface RegisterViewProps {
  accounts: AccountSummary[];
  categories: FormCategoryOption[];
  payees: FormPayeeOption[];
  transactions: TransactionListItem[];
  filters: {
    accountId: string;
    q: string;
    from: string;
    to: string;
  };
  canEdit: boolean;
  locale: SupportedLocale;
  workspaceCurrency: string;
  defaultDate: string;
}

export function RegisterView({
  accounts,
  categories,
  payees,
  transactions,
  filters,
  canEdit,
  locale,
  workspaceCurrency,
  defaultDate,
}: RegisterViewProps) {
  const router = useRouter();
  const t = useTranslations();

  const [accountFilter, setAccountFilter] = useState(filters.accountId);
  const [searchQuery, setSearchQuery] = useState(filters.q);
  const [fromDate, setFromDate] = useState(filters.from);
  const [toDate, setToDate] = useState(filters.to);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionListItem | null>(null);
  const desktopPayeeRef = useRef<HTMLInputElement>(null);

  const singleAccountView = Boolean(filters.accountId);
  const selectedAccount = accounts.find((a) => a.id === filters.accountId) ?? null;

  // Keyboard shortcut: press 'n' outside inputs to jump straight to quick-entry
  useEffect(() => {
    if (!canEdit || accounts.length === 0) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'n' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      if (window.innerWidth < 768) {
        setMobileSheetOpen(true);
      } else {
        desktopPayeeRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canEdit, accounts.length]);

  function applyFilters(next?: { accountId?: string; q?: string; from?: string; to?: string }) {
    const params = new URLSearchParams();
    const acc = next?.accountId ?? accountFilter;
    const q = next?.q ?? searchQuery;
    const from = next?.from ?? fromDate;
    const to = next?.to ?? toDate;
    if (acc) params.set('account', acc);
    if (q.trim()) params.set('q', q.trim());
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const qs = params.toString();
    router.push(qs ? `/ledger?${qs}` : '/ledger');
  }

  async function handleDelete(tx: TransactionListItem) {
    const message = tx.transferGroupId
      ? t('ledger.deleteTransferConfirm')
      : t('ledger.deleteConfirm');
    if (!window.confirm(message)) return;

    const res = await fetch(`/api/transactions/${tx.id}`, { method: 'DELETE' });
    if (res.ok) {
      router.refresh();
    }
  }

  function formatTxTitle(tx: TransactionListItem): string {
    if (tx.transferAccountName) {
      return tx.amountCents < 0
        ? t('ledger.transferTo', { account: tx.transferAccountName })
        : t('ledger.transferFrom', { account: tx.transferAccountName });
    }
    return tx.payeeName ?? tx.memo ?? t('ledger.uncategorized');
  }

  function formatCategorySummary(tx: TransactionListItem): string {
    if (tx.transferGroupId) {
      return t('ledger.kind.transfer');
    }
    if (tx.splits.length > 1) {
      return t('ledger.splitCountBadge', { count: tx.splits.length });
    }
    return tx.splits[0]?.categoryName ?? t('ledger.uncategorized');
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {t('ledger.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{t('ledger.subtitle')}</p>
        </div>

        <div className="flex items-center gap-3">
          {selectedAccount && (
            <div
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-right"
              data-testid="selected-account-balance"
            >
              <div className="text-[11px] text-slate-500">{selectedAccount.name}</div>
              <div className="text-sm font-semibold tabular-nums text-slate-900">
                {formatCents(selectedAccount.currentBalanceCents, locale, selectedAccount.currency)}
              </div>
            </div>
          )}
          {canEdit && accounts.length > 0 && (
            <span className="hidden rounded-md bg-slate-100 px-2.5 py-1 text-xs text-slate-600 md:inline">
              {t('ledger.shortcutHint')}
            </span>
          )}
        </div>
      </div>

      {!canEdit && (
        <div
          className="rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs text-slate-700"
          data-testid="viewer-readonly-banner"
        >
          {t('common.readOnlyHint')}
        </div>
      )}

      {accounts.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <span>{t('ledger.needAccountBanner')}</span>
          <Link
            href="/accounts"
            className="rounded-md bg-amber-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800"
          >
            {t('overview.manageAccounts')}
          </Link>
        </div>
      )}

      {canEdit && accounts.length > 0 && categories.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
          <span>{t('ledger.noCategoriesHint')}</span>
          <Link href="/categories" className="font-medium text-emerald-700 hover:underline">
            {t('overview.manageCategories')}
          </Link>
        </div>
      )}

      {/* Desktop pinned quick-entry bar */}
      {canEdit && accounts.length > 0 && (
        <section className="hidden rounded-xl border border-slate-200 bg-white p-4 shadow-xs md:block">
          <TransactionForm
            accounts={accounts}
            categories={categories}
            payees={payees}
            defaultDate={defaultDate}
            defaultAccountId={filters.accountId || undefined}
            locale={locale}
            currency={selectedAccount?.currency ?? workspaceCurrency}
            inputRef={desktopPayeeRef}
            testIdPrefix="desktop-quick-entry"
            onSaved={() => router.refresh()}
          />
        </section>
      )}

      {/* Filters */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          applyFilters();
        }}
        className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-xs"
      >
        <select
          aria-label={t('ledger.accountLabel')}
          data-testid="ledger-account-filter"
          value={accountFilter}
          onChange={(e) => {
            setAccountFilter(e.target.value);
            applyFilters({ accountId: e.target.value });
          }}
          className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm"
        >
          <option value="">{t('ledger.allAccounts')}</option>
          {accounts.map((acc) => (
            <option key={acc.id} value={acc.id}>
              {acc.name}
            </option>
          ))}
        </select>

        <div className="relative min-w-[180px] flex-1">
          <Search
            className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            data-testid="ledger-search-input"
            placeholder={t('ledger.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9 w-full rounded-md border border-slate-300 pl-8 pr-3 text-sm"
          />
        </div>

        <input
          type="date"
          aria-label={t('ledger.fromDate')}
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="h-9 rounded-md border border-slate-300 px-2.5 text-sm"
        />
        <input
          type="date"
          aria-label={t('ledger.toDate')}
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          className="h-9 rounded-md border border-slate-300 px-2.5 text-sm"
        />

        <Button type="submit" size="sm" variant="secondary">
          {t('common.search')}
        </Button>

        {(filters.accountId || filters.q || filters.from || filters.to) && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setAccountFilter('');
              setSearchQuery('');
              setFromDate('');
              setToDate('');
              router.push('/ledger');
            }}
          >
            {t('common.clear')}
          </Button>
        )}
      </form>

      {/* Register table (desktop) & card stack (mobile) */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
        {transactions.length === 0 ? (
          <p className="p-6 text-center text-sm text-slate-500">{t('ledger.empty')}</p>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm" data-testid="ledger-table">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">{t('ledger.colDate')}</th>
                    {!singleAccountView && <th className="px-4 py-2.5">{t('ledger.colAccount')}</th>}
                    <th className="px-4 py-2.5">{t('ledger.colPayee')}</th>
                    <th className="px-4 py-2.5">{t('ledger.colCategory')}</th>
                    <th className="px-4 py-2.5 text-right">{t('ledger.colAmount')}</th>
                    {singleAccountView && (
                      <th className="px-4 py-2.5 text-right">{t('ledger.colBalance')}</th>
                    )}
                    {canEdit && (
                      <th className="px-4 py-2.5 text-right">{t('ledger.colActions')}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70" data-testid="ledger-row">
                      <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-slate-600">
                        {tx.date}
                      </td>
                      {!singleAccountView && (
                        <td className="whitespace-nowrap px-4 py-2.5 text-slate-700">
                          {tx.accountName}
                        </td>
                      )}
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5 font-medium text-slate-900">
                          {tx.transferGroupId && (
                            <ArrowLeftRight
                              className="h-3.5 w-3.5 shrink-0 text-emerald-700"
                              aria-hidden="true"
                            />
                          )}
                          <span>{formatTxTitle(tx)}</span>
                        </div>
                        {tx.memo && tx.payeeName && (
                          <div className="text-xs text-slate-500">{tx.memo}</div>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                          {formatCategorySummary(tx)}
                        </span>
                        {tx.splits.length > 1 && (
                          <div className="mt-1 space-y-0.5 text-[11px] text-slate-500">
                            {tx.splits.map((s) => (
                              <div key={s.id}>
                                {s.categoryName ?? t('ledger.uncategorized')}:{' '}
                                <span className="tabular-nums">
                                  {formatCents(s.amountCents, locale, tx.accountCurrency)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td
                        className={`whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums ${
                          tx.amountCents < 0 ? 'text-slate-900' : 'text-emerald-700'
                        }`}
                      >
                        {formatCents(tx.amountCents, locale, tx.accountCurrency)}
                      </td>
                      {singleAccountView && (
                        <td
                          className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-slate-600"
                          data-testid="ledger-running-balance"
                        >
                          {tx.runningBalanceCents !== null
                            ? formatCents(tx.runningBalanceCents, locale, tx.accountCurrency)
                            : '—'}
                        </td>
                      )}
                      {canEdit && (
                        <td className="whitespace-nowrap px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={t('common.edit')}
                              onClick={() => setEditingTx(tx)}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={t('common.delete')}
                              data-testid="delete-tx-button"
                              onClick={() => handleDelete(tx)}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile card list */}
            <ul className="divide-y divide-slate-100 md:hidden" data-testid="ledger-mobile-list">
              {transactions.map((tx) => (
                <li key={tx.id} className="p-3.5" data-testid="ledger-mobile-row">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                        {tx.transferGroupId && (
                          <ArrowLeftRight
                            className="h-3.5 w-3.5 shrink-0 text-emerald-700"
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">{formatTxTitle(tx)}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {tx.date} · {tx.accountName} · {formatCategorySummary(tx)}
                      </div>
                      {tx.memo && tx.payeeName && (
                        <div className="mt-0.5 text-xs text-slate-500">{tx.memo}</div>
                      )}
                    </div>

                    <div className="shrink-0 text-right">
                      <div
                        className={`text-sm font-semibold tabular-nums ${
                          tx.amountCents < 0 ? 'text-slate-900' : 'text-emerald-700'
                        }`}
                      >
                        {formatCents(tx.amountCents, locale, tx.accountCurrency)}
                      </div>
                      {singleAccountView && tx.runningBalanceCents !== null && (
                        <div className="text-[11px] tabular-nums text-slate-500">
                          {formatCents(tx.runningBalanceCents, locale, tx.accountCurrency)}
                        </div>
                      )}
                    </div>
                  </div>

                  {canEdit && (
                    <div className="mt-2 flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingTx(tx)}
                      >
                        {t('common.edit')}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(tx)}
                      >
                        {t('common.delete')}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {/* Mobile thumb-friendly floating quick-add button */}
      {canEdit && accounts.length > 0 && (
        <button
          type="button"
          data-testid="mobile-quick-add-fab"
          aria-label={t('ledger.quickAddButton')}
          onClick={() => setMobileSheetOpen(true)}
          className="fixed right-4 bottom-20 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-700 text-white shadow-lg hover:bg-emerald-800 md:hidden"
        >
          <Plus className="h-6 w-6" aria-hidden="true" />
        </button>
      )}

      {/* Mobile bottom sheet quick-entry */}
      {mobileSheetOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-slate-900/50 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={t('ledger.quickAddButton')}
        >
          <div className="max-h-[90dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 pb-8 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {t('ledger.quickAddButton')}
              </h2>
              <button
                type="button"
                aria-label={t('common.cancel')}
                onClick={() => setMobileSheetOpen(false)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <TransactionForm
              accounts={accounts}
              categories={categories}
              payees={payees}
              defaultDate={defaultDate}
              defaultAccountId={filters.accountId || undefined}
              locale={locale}
              currency={selectedAccount?.currency ?? workspaceCurrency}
              testIdPrefix="mobile-quick-entry"
              onSaved={() => {
                setMobileSheetOpen(false);
                router.refresh();
              }}
              onCancel={() => setMobileSheetOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Edit transaction modal */}
      {editingTx && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t('ledger.editTitle')}
        >
          <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">{t('ledger.editTitle')}</h2>
              <button
                type="button"
                aria-label={t('common.cancel')}
                onClick={() => setEditingTx(null)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <TransactionForm
              key={editingTx.id}
              accounts={accounts}
              categories={categories}
              payees={payees}
              defaultDate={editingTx.date}
              locale={locale}
              currency={editingTx.accountCurrency}
              initialTransaction={editingTx}
              testIdPrefix="edit-tx-form"
              onSaved={() => {
                setEditingTx(null);
                router.refresh();
              }}
              onCancel={() => setEditingTx(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
