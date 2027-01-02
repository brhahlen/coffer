'use client';

import {
  Ban,
  Bell,
  BookOpen,
  CalendarClock,
  Check,
  ExternalLink,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  SkipForward,
  Target,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { RecurringStatus } from '@/db/schema';
import { getCategoryDisplayName } from '@/lib/ledger/presets';
import { formatCents, type SupportedLocale } from '@/lib/money';
import { daysUntilIsoDate } from '@/lib/recurring/engine';
import type { BookSubscriptionSummary, RecurringRuleListItem } from '@/lib/recurring/rules';
import {
  RecurringRuleModal,
  type RecurringAccountOption,
  type RecurringCategoryOption,
  type RecurringPayeeOption,
} from './recurring-rule-modal';

export interface LinkedSubscriptionGoalSummary {
  goalId: string;
  goalName: string;
  currentCents: number;
  targetAmountCents: number;
  percentComplete: number;
  isReached: boolean;
}

interface SubscriptionsViewProps {
  today: string;
  activeWorkspaceId: string;
  activeWorkspaceName: string;
  workspaceCurrency: string;
  accounts: RecurringAccountOption[];
  categories: RecurringCategoryOption[];
  payees: RecurringPayeeOption[];
  subscriptions: RecurringRuleListItem[];
  bookSummaries: BookSubscriptionSummary[];
  linkedGoalsByRuleId: Record<string, LinkedSubscriptionGoalSummary>;
  canEdit: boolean;
  locale: SupportedLocale;
}

type SortKey = 'nextDue' | 'monthlyDesc' | 'nameAsc';

export function SubscriptionsView({
  today,
  activeWorkspaceId,
  activeWorkspaceName,
  workspaceCurrency,
  accounts,
  categories,
  payees,
  subscriptions,
  bookSummaries,
  linkedGoalsByRuleId,
  canEdit,
  locale,
}: SubscriptionsViewProps) {
  const router = useRouter();
  const t = useTranslations();

  const [statusFilter, setStatusFilter] = useState<'all' | RecurringStatus>('active');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('nextDue');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<RecurringRuleListItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeExpenses = useMemo(
    () => subscriptions.filter((s) => s.status === 'active' && s.kind === 'expense'),
    [subscriptions],
  );

  const monthlyBurnCents = useMemo(
    () =>
      activeExpenses.reduce(
        (sum, s) => (s.accountCurrency === workspaceCurrency ? sum + s.normalizedMonthlyCents : sum),
        0,
      ),
    [activeExpenses, workspaceCurrency],
  );

  const yearlyBurnCents = useMemo(
    () =>
      activeExpenses.reduce(
        (sum, s) => (s.accountCurrency === workspaceCurrency ? sum + s.normalizedYearlyCents : sum),
        0,
      ),
    [activeExpenses, workspaceCurrency],
  );

  const pausedCount = useMemo(
    () => subscriptions.filter((s) => s.status === 'paused').length,
    [subscriptions],
  );

  const upcomingRenewals = useMemo(() => {
    return subscriptions
      .filter((s) => {
        if (s.status !== 'active' || !s.subscription) return false;
        if (s.endDate && s.nextDueDate > s.endDate) return false;
        const days = daysUntilIsoDate(today, s.nextDueDate);
        return days <= s.subscription.reminderDaysBefore;
      })
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
  }, [subscriptions, today]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { label: string; monthlyCents: number; count: number }>();
    for (const s of activeExpenses) {
      if (s.accountCurrency !== workspaceCurrency) continue;
      const first = s.splits[0];
      const key = first?.categoryId ?? '__uncategorized__';
      const label =
        first?.categoryId && first.categoryName
          ? getCategoryDisplayName(
              { name: first.categoryName, presetKey: first.categoryPresetKey },
              locale,
            )
          : t('ledger.uncategorized');
      const prev = map.get(key) ?? { label, monthlyCents: 0, count: 0 };
      prev.monthlyCents += s.normalizedMonthlyCents;
      prev.count += 1;
      map.set(key, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.monthlyCents - a.monthlyCents);
  }, [activeExpenses, workspaceCurrency, locale, t]);

  const visibleSubscriptions = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const list = subscriptions.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!needle) return true;
      const hay = [
        s.name,
        s.payeeName ?? '',
        s.accountName,
        s.subscription?.notes ?? '',
        ...s.splits.map((sp) => sp.categoryName ?? ''),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(needle);
    });

    return list.sort((a, b) => {
      if (sortBy === 'monthlyDesc') return b.normalizedMonthlyCents - a.normalizedMonthlyCents;
      if (sortBy === 'nameAsc') return a.name.localeCompare(b.name);
      return a.nextDueDate.localeCompare(b.nextDueDate);
    });
  }, [subscriptions, statusFilter, search, sortBy]);

  async function handleStatusChange(rule: RecurringRuleListItem, status: RecurringStatus) {
    setError(null);
    setBusyId(rule.id);
    try {
      const res = await fetch(`/api/recurring/${rule.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handlePost(rule: RecurringRuleListItem) {
    setError(null);
    setBusyId(rule.id);
    try {
      const res = await fetch(`/api/recurring/${rule.id}/post`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedNextDueDate: rule.nextDueDate }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSkip(rule: RecurringRuleListItem) {
    setError(null);
    setBusyId(rule.id);
    try {
      const res = await fetch(`/api/recurring/${rule.id}/skip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedNextDueDate: rule.nextDueDate }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(rule: RecurringRuleListItem) {
    if (!window.confirm(t('recurring.deleteConfirm', { name: rule.name }))) return;
    setError(null);
    setBusyId(rule.id);
    try {
      const res = await fetch(`/api/recurring/${rule.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  function formatCategory(rule: RecurringRuleListItem): string {
    const first = rule.splits[0];
    if (!first?.categoryId || !first.categoryName) return t('ledger.uncategorized');
    return getCategoryDisplayName(
      { name: first.categoryName, presetKey: first.categoryPresetKey },
      locale,
    );
  }

  function formatCycle(rule: RecurringRuleListItem): string {
    const base = t(`recurring.frequencies.${rule.frequency}`);
    return rule.interval === 1 ? base : `${t('recurring.every')} ${rule.interval}× ${base}`;
  }

  function formatDaysBadge(nextDueDate: string): { text: string; tone: 'rose' | 'amber' | 'slate' } {
    const days = daysUntilIsoDate(today, nextDueDate);
    if (days < 0) return { text: t('calendar.daysOverdue', { days: Math.abs(days) }), tone: 'rose' };
    if (days === 0) return { text: t('calendar.dueToday'), tone: 'amber' };
    return { text: t('subscriptions.inDays', { days }), tone: days <= 7 ? 'amber' : 'slate' };
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t('subscriptions.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t('subscriptions.subtitle', { workspace: activeWorkspaceName })}
          </p>
        </div>

        {canEdit && (
          <Button
            type="button"
            data-testid="open-new-subscription-modal"
            disabled={accounts.length === 0}
            onClick={() => {
              setEditingRule(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t('subscriptions.addButton')}</span>
          </Button>
        )}
      </div>

      {!canEdit && (
        <div
          data-testid="viewer-readonly-banner"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
        >
          {t('common.readOnlyHint')}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {/* Burn KPI Cards */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Repeat className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            <span>{t('subscriptions.monthlyBurn')}</span>
          </div>
          <p
            data-testid="subscriptions-monthly-burn"
            className="mt-2 text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100"
          >
            {formatCents(monthlyBurnCents, locale, workspaceCurrency)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <CalendarClock className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            <span>{t('subscriptions.yearlyBurn')}</span>
          </div>
          <p
            data-testid="subscriptions-yearly-burn"
            className="mt-2 text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100"
          >
            {formatCents(yearlyBurnCents, locale, workspaceCurrency)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t('subscriptions.activeCountLabel')}
          </div>
          <p
            data-testid="subscriptions-active-count"
            className="mt-2 text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100"
          >
            {activeExpenses.length}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t('subscriptions.pausedMeta', { count: pausedCount })}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Bell className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>{t('subscriptions.renewingSoonLabel')}</span>
          </div>
          <p
            data-testid="subscriptions-renewing-count"
            className={`mt-2 text-2xl font-semibold tabular-nums ${
              upcomingRenewals.length > 0
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {upcomingRenewals.length}
          </p>
        </div>
      </section>

      {/* Upcoming Renewals Alert Strip */}
      {upcomingRenewals.length > 0 && (
        <section
          data-testid="subscriptions-upcoming-renewals"
          className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/30"
        >
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-amber-950 dark:text-amber-200">
            <Bell className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>{t('subscriptions.upcomingRenewalsTitle')}</span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {upcomingRenewals.map((sub) => {
              const badge = formatDaysBadge(sub.nextDueDate);
              return (
                <div
                  key={sub.id}
                  className="flex flex-col justify-between gap-2 rounded-lg border border-amber-200/80 bg-white p-3 dark:border-amber-900/50 dark:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {sub.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {sub.nextDueDate} · {sub.accountName}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        badge.tone === 'rose'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      }`}
                    >
                      {badge.text}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatCents(sub.amountCents, locale, sub.accountCurrency)}
                    </span>
                    {canEdit && (
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyId === sub.id}
                          onClick={() => handlePost(sub)}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('recurring.markPaid')}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyId === sub.id}
                          onClick={() => handleSkip(sub)}
                        >
                          <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Breakdown Row: Category + Across Books */}
      <section className="grid gap-4 lg:grid-cols-2">
        {/* Category Breakdown */}
        <div
          data-testid="subscriptions-category-breakdown"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('subscriptions.byCategoryTitle')}
          </h2>
          {categoryBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('subscriptions.breakdownEmpty')}
            </p>
          ) : (
            <ul className="space-y-2.5">
              {categoryBreakdown.map((item) => {
                const pct =
                  monthlyBurnCents > 0
                    ? Math.round((item.monthlyCents / monthlyBurnCents) * 100)
                    : 0;
                return (
                  <li key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {item.label}{' '}
                        <span className="text-slate-400">({item.count})</span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCents(item.monthlyCents, locale, workspaceCurrency)}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          {' '}
                          / {t('subscriptions.perMonthShort')} ({pct}%)
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Cross-Book Breakdown */}
        <div
          data-testid="subscriptions-book-breakdown"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mb-3 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('subscriptions.byBookTitle')}
            </h2>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {bookSummaries.map((book) => {
              const isActive = book.workspaceId === activeWorkspaceId;
              return (
                <li
                  key={book.workspaceId}
                  className="flex items-center justify-between gap-2 py-2 text-xs sm:text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {book.workspaceName}
                      </span>
                      {isActive && (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          {t('workspaces.activeBadge')}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t('subscriptions.bookActiveCount', { count: book.activeCount })}
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatCents(book.monthlyCents, locale, book.currency)}{' '}
                      <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                        / {t('subscriptions.perMonthShort')}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatCents(book.yearlyCents, locale, book.currency)} /{' '}
                      {t('subscriptions.perYearShort')}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* Subscriptions Directory */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-md border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-950">
            {(['active', 'paused', 'cancelled', 'all'] as const).map((st) => (
              <button
                key={st}
                type="button"
                data-testid={`subscriptions-tab-${st}`}
                onClick={() => setStatusFilter(st)}
                className={`rounded px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {st === 'all' ? t('subscriptions.filterAll') : t(`recurring.statuses.${st}`)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('subscriptions.searchPlaceholder')}
              className="h-8 w-44 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <select
              aria-label={t('subscriptions.sortLabel')}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="nextDue">{t('subscriptions.sortNextDue')}</option>
              <option value="monthlyDesc">{t('subscriptions.sortHighest')}</option>
              <option value="nameAsc">{t('subscriptions.sortName')}</option>
            </select>
          </div>
        </div>

        {visibleSubscriptions.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
            {t('subscriptions.empty')}
          </p>
        ) : (
          <ul
            data-testid="subscriptions-list"
            className="divide-y divide-slate-100 dark:divide-slate-800"
          >
            {visibleSubscriptions.map((sub) => {
              const badge = formatDaysBadge(sub.nextDueDate);
              return (
                <li
                  key={sub.id}
                  data-testid={`subscription-row-${sub.name}`}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {sub.name}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {formatCategory(sub)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          sub.status === 'active'
                            ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : sub.status === 'paused'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {t(`recurring.statuses.${sub.status}`)}
                      </span>
                      {sub.autoPost && (
                        <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                          {t('recurring.autoPostBadge')}
                        </span>
                      )}
                      {sub.subscription?.providerUrl && (
                        <a
                          href={sub.subscription.providerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={t('subscriptions.openProvider')}
                          className="inline-flex items-center text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>{sub.accountName}</span>
                      <span>·</span>
                      <span>{formatCycle(sub)}</span>
                      {sub.status === 'active' && (
                        <>
                          <span>·</span>
                          <span>
                            {t('subscriptions.nextRenewal', { date: sub.nextDueDate })}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              badge.tone === 'rose'
                                ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                                : badge.tone === 'amber'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {badge.text}
                          </span>
                        </>
                      )}
                      {sub.status === 'cancelled' && sub.subscription?.cancelledAt && (
                        <>
                          <span>·</span>
                          <span>
                            {t('subscriptions.cancelledOn', { date: sub.subscription.cancelledAt })}
                          </span>
                        </>
                      )}
                      {sub.subscription && !sub.subscription.autoRenew && (
                        <>
                          <span>·</span>
                          <span>{t('subscriptions.manualRenew')}</span>
                        </>
                      )}
                    </div>

                    {sub.subscription?.notes && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {sub.subscription.notes}
                      </p>
                    )}

                    {(() => {
                      const linkedGoal = linkedGoalsByRuleId[sub.id];
                      if (linkedGoal) {
                        return (
                          <div className="mt-1.5">
                            <Link
                              href="/budgets?tab=goals"
                              data-testid={`sub-goal-badge-${sub.name}`}
                              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                linkedGoal.isReached
                                  ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-sky-50 text-sky-800 hover:bg-sky-100 dark:bg-sky-950/60 dark:text-sky-300'
                              }`}
                            >
                              <Target className="h-3 w-3" aria-hidden="true" />
                              <span className="tabular-nums">
                                {t('subscriptions.savedGoalBadge', {
                                  saved: formatCents(
                                    linkedGoal.currentCents,
                                    locale,
                                    sub.accountCurrency,
                                  ),
                                  target: formatCents(
                                    linkedGoal.targetAmountCents,
                                    locale,
                                    sub.accountCurrency,
                                  ),
                                  percent: linkedGoal.percentComplete,
                                })}
                              </span>
                            </Link>
                          </div>
                        );
                      }
                      if (
                        canEdit &&
                        sub.status === 'active' &&
                        sub.kind === 'expense' &&
                        (sub.frequency === 'yearly' || sub.frequency === 'quarterly')
                      ) {
                        return (
                          <div className="mt-1.5">
                            <Link
                              href={`/budgets?tab=goals&fromRule=${sub.id}`}
                              data-testid={`sub-create-goal-${sub.name}`}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                            >
                              <Target className="h-3 w-3" aria-hidden="true" />
                              <span>{t('subscriptions.createSinkingFund')}</span>
                            </Link>
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="text-right tabular-nums">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {formatCents(sub.amountCents, locale, sub.accountCurrency)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatCents(sub.normalizedMonthlyCents, locale, sub.accountCurrency)} /{' '}
                        {t('subscriptions.perMonthShort')}
                      </div>
                    </div>

                    {canEdit && (
                      <div className="flex items-center gap-1">
                        {sub.status === 'active' && (
                          <button
                            type="button"
                            title={t('recurring.markPaid')}
                            data-testid={`sub-post-${sub.name}`}
                            disabled={busyId === sub.id}
                            onClick={() => handlePost(sub)}
                            className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/60 cursor-pointer"
                          >
                            <Check className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                        {sub.status === 'active' ? (
                          <button
                            type="button"
                            title={t('recurring.pause')}
                            data-testid={`sub-pause-${sub.name}`}
                            disabled={busyId === sub.id}
                            onClick={() => handleStatusChange(sub, 'paused')}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
                          >
                            <Pause className="h-4 w-4" aria-hidden="true" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            title={t('recurring.resume')}
                            data-testid={`sub-resume-${sub.name}`}
                            disabled={busyId === sub.id}
                            onClick={() => handleStatusChange(sub, 'active')}
                            className="rounded p-1.5 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700 dark:text-slate-400 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-400 cursor-pointer"
                          >
                            <Play className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                        {sub.status !== 'cancelled' && (
                          <button
                            type="button"
                            title={t('subscriptions.cancelAction')}
                            data-testid={`sub-cancel-${sub.name}`}
                            disabled={busyId === sub.id}
                            onClick={() => handleStatusChange(sub, 'cancelled')}
                            className="rounded p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700 dark:text-slate-400 dark:hover:bg-amber-950/60 dark:hover:text-amber-400 cursor-pointer"
                          >
                            <Ban className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          title={t('common.edit')}
                          onClick={() => {
                            setEditingRule(sub);
                            setModalOpen(true);
                          }}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          title={t('common.delete')}
                          disabled={busyId === sub.id}
                          onClick={() => handleDelete(sub)}
                          className="rounded p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700 dark:text-slate-400 dark:hover:bg-rose-950/60 dark:hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <RecurringRuleModal
        key={editingRule ? editingRule.id : `new-sub-${modalOpen}`}
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={() => router.refresh()}
        accounts={accounts}
        categories={categories}
        payees={payees}
        locale={locale}
        currency={workspaceCurrency}
        defaultDate={today}
        defaultSubscription={true}
        initialRule={editingRule}
      />
    </div>
  );
}
