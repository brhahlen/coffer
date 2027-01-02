'use client';

import { Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ACCOUNT_TYPES, type AccountType } from '@/db/schema';
import { formatCents, type SupportedLocale } from '@/lib/money';

interface AccountItem {
  id: string;
  name: string;
  type: AccountType;
  currency: string;
  openingBalanceCents: number;
  openingBalanceDate: string;
  currentBalanceCents: number;
  earmarkedGoalsCents: number;
  freeBalanceCents: number;
  isArchived: boolean;
}

interface AccountsManagerProps {
  accounts: AccountItem[];
  workspaceCurrency: string;
  canEdit: boolean;
  locale: SupportedLocale;
  defaultDate: string;
}

function centsToInput(cents: number, locale: SupportedLocale): string {
  const neg = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const major = Math.floor(abs / 100);
  const minor = String(abs % 100).padStart(2, '0');
  return `${neg}${major}${locale === 'nl' ? ',' : '.'}${minor}`;
}

export function AccountsManager({
  accounts,
  workspaceCurrency,
  canEdit,
  locale,
  defaultDate,
}: AccountsManagerProps) {
  const router = useRouter();
  const t = useTranslations();

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('checking');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingDate, setOpeningDate] = useState(defaultDate);
  const [showArchived, setShowArchived] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState<AccountType>('checking');
  const [editOpening, setEditOpening] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!createOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setCreateOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [createOpen]);

  const visibleAccounts = showArchived ? accounts : accounts.filter((a) => !a.isArchived);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          type,
          currency: workspaceCurrency,
          openingBalance,
          openingBalanceDate: openingDate,
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      setName('');
      setOpeningBalance('0');
      setCreateOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  function startEdit(acc: AccountItem) {
    setEditingId(acc.id);
    setEditName(acc.name);
    setEditType(acc.type);
    setEditOpening(centsToInput(acc.openingBalanceCents, locale));
    setError(null);
  }

  async function handleSaveEdit(e: React.FormEvent, id: string) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/accounts/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName,
          type: editType,
          openingBalance: editOpening,
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      setEditingId(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function toggleArchive(acc: AccountItem) {
    setError(null);
    const res = await fetch(`/api/accounts/${acc.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isArchived: !acc.isArchived }),
    });
    if (res.ok) {
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t('accounts.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t('accounts.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>{t('common.showArchived')}</span>
          </label>
          {canEdit && (
            <Button
              type="button"
              data-testid="open-new-account-modal"
              onClick={() => {
                setError(null);
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t('accounts.createTitle')}</span>
            </Button>
          )}
        </div>
      </div>

      {!canEdit && (
        <div className="rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300">
          {t('common.readOnlyHint')}
        </div>
      )}

      {error && !createOpen && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
          {error}
        </div>
      )}

      {canEdit && createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCreateOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('accounts.createTitle')}
            data-testid="new-account-modal"
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t('accounts.createTitle')}
              </h2>
              <button
                type="button"
                aria-label={t('common.cancel')}
                onClick={() => setCreateOpen(false)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {error && (
              <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
                {error}
              </div>
            )}

            <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('accounts.nameLabel')}
                </span>
                <input
                  type="text"
                  required
                  autoFocus
                  data-testid="account-name-input"
                  placeholder={t('accounts.namePlaceholder')}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('accounts.typeLabel')}
                </span>
                <select
                  data-testid="account-type-select"
                  value={type}
                  onChange={(e) => setType(e.target.value as AccountType)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {ACCOUNT_TYPES.map((accountType) => (
                    <option key={accountType} value={accountType}>
                      {t(`accounts.types.${accountType}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('accounts.openingBalanceLabel')} ({workspaceCurrency})
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  data-testid="account-opening-input"
                  placeholder={t('accounts.openingBalancePlaceholder')}
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('accounts.openingDateLabel')}
                </span>
                <input
                  type="date"
                  required
                  value={openingDate}
                  onChange={(e) => setOpeningDate(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <div className="mt-2 flex items-center justify-end gap-2 sm:col-span-2">
                <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={busy} data-testid="create-account-button">
                  {t('accounts.createButton')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {visibleAccounts.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('accounts.empty')}</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="accounts-list">
            {visibleAccounts.map((acc) => (
              <li key={acc.id} className="py-3">
                {editingId === acc.id ? (
                  <form
                    onSubmit={(e) => handleSaveEdit(e, acc.id)}
                    className="flex flex-wrap items-end gap-2"
                  >
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="min-w-[180px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <select
                      value={editType}
                      onChange={(e) => setEditType(e.target.value as AccountType)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {ACCOUNT_TYPES.map((accountType) => (
                        <option key={accountType} value={accountType}>
                          {t(`accounts.types.${accountType}`)}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      value={editOpening}
                      onChange={(e) => setEditOpening(e.target.value)}
                      className="w-32 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <Button type="submit" size="sm" disabled={busy}>
                      {t('common.save')}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditingId(null)}
                    >
                      {t('common.cancel')}
                    </Button>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/ledger?account=${acc.id}`}
                          className="text-sm font-semibold text-slate-900 hover:text-emerald-700 hover:underline dark:text-slate-100 dark:hover:text-emerald-400"
                        >
                          {acc.name}
                        </Link>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {t(`accounts.types.${acc.type}`)}
                        </span>
                        {acc.isArchived && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            {t('common.archivedBadge')}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {t('accounts.openingBalanceMeta', {
                          amount: formatCents(acc.openingBalanceCents, locale, acc.currency),
                          date: acc.openingBalanceDate,
                        })}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t('accounts.currentBalance')}
                        </div>
                        <div
                          className={`text-sm font-semibold tabular-nums ${
                            acc.currentBalanceCents < 0
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                          data-testid={`account-balance-${acc.name}`}
                        >
                          {formatCents(acc.currentBalanceCents, locale, acc.currency)}
                        </div>
                        {acc.earmarkedGoalsCents > 0 && (
                          <div
                            data-testid={`account-free-${acc.name}`}
                            className={`text-[11px] tabular-nums ${
                              acc.freeBalanceCents < 0
                                ? 'font-medium text-rose-700 dark:text-rose-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {t('accountsSidebar.freeBalance', {
                              amount: formatCents(acc.freeBalanceCents, locale, acc.currency),
                            })}{' '}
                            ·{' '}
                            {t('accountsSidebar.inGoals', {
                              amount: formatCents(acc.earmarkedGoalsCents, locale, acc.currency),
                            })}
                          </div>
                        )}
                      </div>

                      {canEdit && (
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => startEdit(acc)}
                          >
                            {t('common.edit')}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => toggleArchive(acc)}
                          >
                            {acc.isArchived ? t('common.unarchive') : t('common.archive')}
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
