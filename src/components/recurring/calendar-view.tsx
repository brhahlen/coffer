'use client';

import {
  AlertTriangle,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  List,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  SkipForward,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { RecurringStatus } from '@/db/schema';
import { getCategoryDisplayName } from '@/lib/ledger/presets';
import type { TransactionListItem } from '@/lib/ledger/transactions';
import { formatCents, parseAmountToCents, type SupportedLocale } from '@/lib/money';
import {
  addDaysIso,
  computeProjectedBalances,
  daysInMonth,
  daysUntilIsoDate,
  expandRuleOccurrences,
  formatIsoDateParts,
  PROJECTION_HORIZONS,
  type ProjectionHorizon,
} from '@/lib/recurring/engine';
import type { RecurringRuleListItem } from '@/lib/recurring/rules';
import { ProjectionChart } from './projection-chart';
import {
  RecurringRuleModal,
  type RecurringAccountOption,
  type RecurringCategoryOption,
  type RecurringPayeeOption,
} from './recurring-rule-modal';

export interface CalendarAccountItem extends RecurringAccountOption {
  currentBalanceCents: number;
}

interface CalendarViewProps {
  year: number;
  month: number; // 1..12
  today: string;
  accounts: CalendarAccountItem[];
  categories: RecurringCategoryOption[];
  payees: RecurringPayeeOption[];
  rules: RecurringRuleListItem[];
  transactions: TransactionListItem[];
  initialAccountId: string;
  initialHorizon: ProjectionHorizon;
  initialView: 'month' | 'agenda';
  initialLowBalanceThresholdCents: number;
  canEdit: boolean;
  locale: SupportedLocale;
  workspaceCurrency: string;
}

interface ScheduledOccurrenceItem {
  key: string;
  date: string;
  rule: RecurringRuleListItem;
  signedAmountCents: number;
  isNextDue: boolean;
}

function centsToInput(cents: number, locale: SupportedLocale): string {
  const abs = Math.abs(cents);
  const major = Math.floor(abs / 100);
  const minor = String(abs % 100).padStart(2, '0');
  return `${major}${locale === 'nl' ? ',' : '.'}${minor}`;
}

/**
 * Returns the 35 or 42 ISO dates for a Monday-first calendar month grid.
 */
function buildMonthGrid(year: number, month: number): string[] {
  const firstIso = formatIsoDateParts(year, month, 1);
  const firstUtc = new Date(Date.UTC(year, month - 1, 1));
  const mondayOffset = (firstUtc.getUTCDay() + 6) % 7; // Mon=0..Sun=6
  const totalDays = daysInMonth(year, month);
  const cellCount = Math.ceil((mondayOffset + totalDays) / 7) * 7;
  const startIso = addDaysIso(firstIso, -mondayOffset);

  const cells: string[] = [];
  for (let i = 0; i < cellCount; i++) {
    cells.push(addDaysIso(startIso, i));
  }
  return cells;
}

function monthParam(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const zero = year * 12 + (month - 1) + delta;
  return { year: Math.floor(zero / 12), month: ((zero % 12) + 12) % 12 + 1 };
}

export function CalendarView({
  year,
  month,
  today,
  accounts,
  categories,
  payees,
  rules,
  transactions,
  initialAccountId,
  initialHorizon,
  initialView,
  initialLowBalanceThresholdCents,
  canEdit,
  locale,
  workspaceCurrency,
}: CalendarViewProps) {
  const router = useRouter();
  const t = useTranslations();

  const [viewMode, setViewMode] = useState<'month' | 'agenda'>(initialView);
  const [accountFilter, setAccountFilter] = useState(initialAccountId);
  const [horizon, setHorizon] = useState<ProjectionHorizon>(initialHorizon);
  const [ruleStatusFilter, setRuleStatusFilter] = useState<'all' | RecurringStatus>('active');

  const currentMonthPrefix = monthParam(year, month);
  const defaultSelectedDay = today.startsWith(currentMonthPrefix)
    ? today
    : formatIsoDateParts(year, month, 1);
  const [selectedDay, setSelectedDay] = useState<string>(defaultSelectedDay);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalDefaultDate, setModalDefaultDate] = useState(today);
  const [editingRule, setEditingRule] = useState<RecurringRuleListItem | null>(null);

  const [thresholdCents, setThresholdCents] = useState(initialLowBalanceThresholdCents);
  const [thresholdInput, setThresholdInput] = useState(
    centsToInput(initialLowBalanceThresholdCents, locale),
  );
  const [thresholdSaving, setThresholdSaving] = useState(false);
  const [thresholdSaved, setThresholdSaved] = useState(false);
  const [thresholdError, setThresholdError] = useState<string | null>(null);

  const [customPostRuleId, setCustomPostRuleId] = useState<string | null>(null);
  const [customPostDate, setCustomPostDate] = useState(today);
  const [customPostAmount, setCustomPostAmount] = useState('');

  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const gridDates = useMemo(() => buildMonthGrid(year, month), [year, month]);
  const gridStart = gridDates[0];
  const gridEnd = gridDates[gridDates.length - 1];

  const monthHeading = useMemo(() => {
    const dt = new Date(Date.UTC(year, month - 1, 1));
    return new Intl.DateTimeFormat(locale === 'nl' ? 'nl-NL' : 'en-GB', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  }, [year, month, locale]);

  const weekdayLabels = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale === 'nl' ? 'nl-NL' : 'en-GB', {
      weekday: 'short',
      timeZone: 'UTC',
    });
    // 2027-01-04 is a Monday
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(Date.UTC(2027, 0, 4 + i))));
  }, [locale]);

  const filteredTransactions = useMemo(() => {
    if (!accountFilter) return transactions;
    return transactions.filter((tx) => tx.accountId === accountFilter);
  }, [transactions, accountFilter]);

  const filteredRules = useMemo(() => {
    if (!accountFilter) return rules;
    return rules.filter(
      (r) => r.accountId === accountFilter || r.transferAccountId === accountFilter,
    );
  }, [rules, accountFilter]);

  const scheduledByDate = useMemo(() => {
    const map = new Map<string, ScheduledOccurrenceItem[]>();
    for (const rule of filteredRules) {
      if (rule.status !== 'active') continue;
      const dates = expandRuleOccurrences(rule, gridStart, gridEnd, 100);
      for (const d of dates) {
        let signed = rule.kind === 'expense' ? -rule.amountCents : rule.amountCents;
        if (rule.kind === 'transfer') {
          if (accountFilter) {
            signed = rule.transferAccountId === accountFilter ? rule.amountCents : -rule.amountCents;
          } else {
            signed = 0;
          }
        }
        const list = map.get(d) ?? [];
        list.push({
          key: `${rule.id}:${d}`,
          date: d,
          rule,
          signedAmountCents: signed,
          isNextDue: d === rule.nextDueDate,
        });
        map.set(d, list);
      }
    }
    return map;
  }, [filteredRules, gridStart, gridEnd, accountFilter]);

  const postedByDate = useMemo(() => {
    const map = new Map<string, TransactionListItem[]>();
    for (const tx of filteredTransactions) {
      const list = map.get(tx.date) ?? [];
      list.push(tx);
      map.set(tx.date, list);
    }
    return map;
  }, [filteredTransactions]);

  const dueNowRules = useMemo(
    () =>
      filteredRules.filter(
        (r) =>
          r.status === 'active' &&
          r.nextDueDate <= today &&
          (!r.endDate || r.nextDueDate <= r.endDate),
      ),
    [filteredRules, today],
  );

  const projection = useMemo(
    () =>
      computeProjectedBalances({
        accounts,
        rules,
        today,
        horizonDays: horizon,
        workspaceCurrency,
        accountId: accountFilter || null,
        lowBalanceThresholdCents: thresholdCents,
      }),
    [accounts, rules, today, horizon, workspaceCurrency, accountFilter, thresholdCents],
  );

  // Full 365-day lookup map so future calendar day cells can display projected end-of-day balance
  const dayProjectedBalanceMap = useMemo(() => {
    const full =
      horizon === 365
        ? projection
        : computeProjectedBalances({
            accounts,
            rules,
            today,
            horizonDays: 365,
            workspaceCurrency,
            accountId: accountFilter || null,
            lowBalanceThresholdCents: thresholdCents,
          });
    return new Map(full.points.map((p) => [p.date, p.balanceCents]));
  }, [accounts, rules, today, horizon, projection, workspaceCurrency, accountFilter, thresholdCents]);

  const agendaDates = useMemo(() => {
    const monthDates = gridDates.filter((d) => d.startsWith(currentMonthPrefix));
    return monthDates.filter(
      (d) => (postedByDate.get(d)?.length ?? 0) > 0 || (scheduledByDate.get(d)?.length ?? 0) > 0,
    );
  }, [gridDates, currentMonthPrefix, postedByDate, scheduledByDate]);

  const visibleManagedRules = useMemo(() => {
    if (ruleStatusFilter === 'all') return filteredRules;
    return filteredRules.filter((r) => r.status === ruleStatusFilter);
  }, [filteredRules, ruleStatusFilter]);

  function navigateMonth(targetYear: number, targetMonth: number) {
    const params = new URLSearchParams();
    params.set('month', monthParam(targetYear, targetMonth));
    if (accountFilter) params.set('account', accountFilter);
    if (horizon !== 30) params.set('horizon', String(horizon));
    if (viewMode !== 'month') params.set('view', viewMode);
    router.push(`/calendar?${params.toString()}`);
  }

  function openCreateModal(prefillDate?: string) {
    setEditingRule(null);
    setModalDefaultDate(prefillDate ?? today);
    setModalOpen(true);
  }

  function openEditModal(rule: RecurringRuleListItem) {
    setEditingRule(rule);
    setModalDefaultDate(rule.nextDueDate);
    setModalOpen(true);
  }

  async function handleSaveThreshold(e: React.FormEvent) {
    e.preventDefault();
    setThresholdError(null);
    setThresholdSaved(false);

    let parsedCents: number;
    try {
      parsedCents = parseAmountToCents(thresholdInput);
      if (parsedCents < 0) throw new Error('negative');
    } catch {
      setThresholdError(t('calendar.thresholdInvalid'));
      return;
    }

    setThresholdSaving(true);
    try {
      const res = await fetch('/api/user/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lowBalanceThresholdCents: parsedCents }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        lowBalanceThresholdCents?: number;
      } | null;
      if (!res.ok) {
        setThresholdError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      const next = data?.lowBalanceThresholdCents ?? parsedCents;
      setThresholdCents(next);
      setThresholdInput(centsToInput(next, locale));
      setThresholdSaved(true);
      router.refresh();
    } finally {
      setThresholdSaving(false);
    }
  }

  async function handlePost(
    rule: RecurringRuleListItem,
    overrides?: { date?: string; amount?: string },
  ) {
    setActionError(null);
    setBusyRuleId(rule.id);
    try {
      const payload: Record<string, unknown> = {
        expectedNextDueDate: rule.nextDueDate,
      };
      if (overrides?.date) payload.date = overrides.date;
      if (overrides?.amount) payload.amount = overrides.amount;

      const res = await fetch(`/api/recurring/${rule.id}/post`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setActionError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      setCustomPostRuleId(null);
      router.refresh();
    } finally {
      setBusyRuleId(null);
    }
  }

  async function handleSkip(rule: RecurringRuleListItem) {
    setActionError(null);
    setBusyRuleId(rule.id);
    try {
      const res = await fetch(`/api/recurring/${rule.id}/skip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedNextDueDate: rule.nextDueDate }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setActionError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      router.refresh();
    } finally {
      setBusyRuleId(null);
    }
  }

  async function handleToggleStatus(rule: RecurringRuleListItem, nextStatus: RecurringStatus) {
    setActionError(null);
    setBusyRuleId(rule.id);
    try {
      const res = await fetch(`/api/recurring/${rule.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setActionError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      router.refresh();
    } finally {
      setBusyRuleId(null);
    }
  }

  async function handleDeleteRule(rule: RecurringRuleListItem) {
    if (!window.confirm(t('recurring.deleteConfirm', { name: rule.name }))) {
      return;
    }
    setActionError(null);
    setBusyRuleId(rule.id);
    try {
      const res = await fetch(`/api/recurring/${rule.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setActionError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      router.refresh();
    } finally {
      setBusyRuleId(null);
    }
  }

  function formatRuleFrequency(rule: RecurringRuleListItem): string {
    const base = t(`recurring.frequencies.${rule.frequency}`);
    return rule.interval === 1 ? base : `${t('recurring.every')} ${rule.interval}× ${base}`;
  }

  function formatRuleCategory(rule: RecurringRuleListItem): string {
    if (rule.kind === 'transfer') {
      return rule.transferAccountName
        ? t('ledger.transferTo', { account: rule.transferAccountName })
        : t('ledger.kind.transfer');
    }
    if (rule.splits.length > 1) {
      return t('ledger.splitCountBadge', { count: rule.splits.length });
    }
    const first = rule.splits[0];
    if (!first?.categoryId || !first.categoryName) return t('ledger.uncategorized');
    return getCategoryDisplayName(
      { name: first.categoryName, presetKey: first.categoryPresetKey },
      locale,
    );
  }

  const prevM = shiftMonth(year, month, -1);
  const nextM = shiftMonth(year, month, 1);
  const todayParts = today.split('-').map(Number);

  const selectedDayPosted = postedByDate.get(selectedDay) ?? [];
  const selectedDayScheduled = scheduledByDate.get(selectedDay) ?? [];
  const selectedDayProjectedBalance = dayProjectedBalanceMap.get(selectedDay);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t('calendar.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t('calendar.subtitle')}
          </p>
        </div>

        {canEdit && (
          <Button
            type="button"
            data-testid="open-new-recurring-modal"
            disabled={accounts.length === 0}
            onClick={() => openCreateModal(today)}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t('recurring.addButton')}</span>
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

      {accounts.length === 0 && (
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          {t('ledger.needAccountBanner')}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
        >
          {actionError}
        </div>
      )}

      {/* Due today / Overdue Strip */}
      {dueNowRules.length > 0 && (
        <section
          data-testid="calendar-due-now-section"
          className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/30"
        >
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-amber-950 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>{t('calendar.dueNowTitle', { count: dueNowRules.length })}</span>
          </div>
          <ul className="space-y-2">
            {dueNowRules.map((rule) => {
              const deltaDays = daysUntilIsoDate(today, rule.nextDueDate);
              const isCustomOpen = customPostRuleId === rule.id;
              return (
                <li
                  key={rule.id}
                  data-testid={`due-rule-${rule.name}`}
                  className="rounded-lg border border-amber-200/80 bg-white p-3 dark:border-amber-900/50 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {rule.name}
                        </span>
                        {rule.subscription && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                            <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                            {t('subscriptions.badge')}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {rule.nextDueDate} · {rule.accountName} ·{' '}
                        <span
                          className={
                            deltaDays < 0
                              ? 'font-medium text-rose-700 dark:text-rose-400'
                              : 'font-medium text-amber-700 dark:text-amber-400'
                          }
                        >
                          {deltaDays === 0
                            ? t('calendar.dueToday')
                            : t('calendar.daysOverdue', { days: Math.abs(deltaDays) })}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-sm font-semibold tabular-nums ${
                          rule.kind === 'income'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {formatCents(
                          rule.kind === 'expense' ? -rule.amountCents : rule.amountCents,
                          locale,
                          rule.accountCurrency,
                        )}
                      </span>
                      {canEdit && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            data-testid={`post-rule-${rule.name}`}
                            disabled={busyRuleId === rule.id}
                            onClick={() => handlePost(rule)}
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t('recurring.markPaid')}</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busyRuleId === rule.id}
                            onClick={() => {
                              if (isCustomOpen) {
                                setCustomPostRuleId(null);
                              } else {
                                setCustomPostRuleId(rule.id);
                                setCustomPostDate(today);
                                setCustomPostAmount(centsToInput(rule.amountCents, locale));
                              }
                            }}
                          >
                            {t('recurring.adjustPost')}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            data-testid={`skip-rule-${rule.name}`}
                            disabled={busyRuleId === rule.id}
                            onClick={() => handleSkip(rule)}
                          >
                            <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t('recurring.skip')}</span>
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {isCustomOpen && canEdit && (
                    <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          {t('ledger.dateLabel')}
                        </label>
                        <input
                          type="date"
                          value={customPostDate}
                          onChange={(e) => setCustomPostDate(e.target.value)}
                          className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          {t('ledger.amountLabel')}
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={customPostAmount}
                          onChange={(e) => setCustomPostAmount(e.target.value)}
                          className="h-8 w-28 rounded-md border border-slate-300 bg-white px-2 text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyRuleId === rule.id}
                        onClick={() =>
                          handlePost(rule, { date: customPostDate, amount: customPostAmount })
                        }
                      >
                        {t('recurring.confirmPost')}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Main Calendar Card (Month Grid + Agenda View) */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {/* Calendar Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label={t('calendar.prevMonth')}
              data-testid="calendar-prev-month"
              onClick={() => navigateMonth(prevM.year, prevM.month)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <h2
              data-testid="calendar-month-heading"
              className="min-w-36 text-center text-sm font-semibold capitalize text-slate-900 dark:text-slate-100 sm:min-w-44 sm:text-base"
            >
              {monthHeading}
            </h2>
            <button
              type="button"
              aria-label={t('calendar.nextMonth')}
              data-testid="calendar-next-month"
              onClick={() => navigateMonth(nextM.year, nextM.month)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedDay(today);
                navigateMonth(todayParts[0], todayParts[1]);
              }}
              className="ml-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              {t('calendar.today')}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={t('ledger.accountLabel')}
              data-testid="calendar-account-filter"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="">{t('ledger.allAccounts')}</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-md border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-950">
              <button
                type="button"
                data-testid="calendar-view-month"
                onClick={() => setViewMode('month')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  viewMode === 'month'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('calendar.monthView')}</span>
              </button>
              <button
                type="button"
                data-testid="calendar-view-agenda"
                onClick={() => setViewMode('agenda')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  viewMode === 'agenda'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('calendar.agendaView')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
            {t('calendar.legendPostedIncome')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-500 dark:bg-slate-400" />
            {t('calendar.legendPostedExpense')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-dashed border-indigo-600 bg-indigo-100 dark:border-indigo-400 dark:bg-indigo-950" />
            {t('calendar.legendScheduled')}
          </span>
        </div>

        {viewMode === 'month' ? (
          <div>
            {/* 7-column Weekday Header */}
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/70 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
              {weekdayLabels.map((label) => (
                <div key={label} className="py-2">
                  {label}
                </div>
              ))}
            </div>

            {/* 7-column Month Grid */}
            <div
              data-testid="calendar-month-grid"
              className="grid grid-cols-7 divide-x divide-y divide-slate-200 dark:divide-slate-800"
            >
              {gridDates.map((isoDate) => {
                const inMonth = isoDate.startsWith(currentMonthPrefix);
                const isToday = isoDate === today;
                const isSelected = isoDate === selectedDay;
                const dayNumber = Number(isoDate.slice(8, 10));
                const posted = postedByDate.get(isoDate) ?? [];
                const scheduled = scheduledByDate.get(isoDate) ?? [];
                const totalItems = posted.length + scheduled.length;
                const eodProjected = dayProjectedBalanceMap.get(isoDate);
                const isDipWarning =
                  eodProjected !== undefined &&
                  isoDate >= today &&
                  totalItems > 0 &&
                  eodProjected < thresholdCents;

                // Combine up to 3 preview pills on desktop (scheduled first on future days, posted first on past)
                const previewItems: Array<{
                  key: string;
                  label: string;
                  amountCents: number;
                  currency: string;
                  kind: 'posted' | 'scheduled';
                  isSub: boolean;
                }> = [];

                for (const tx of posted) {
                  previewItems.push({
                    key: `p-${tx.id}`,
                    label: tx.transferAccountName
                      ? tx.transferAccountName
                      : (tx.payeeName ?? tx.memo ?? t('ledger.uncategorized')),
                    amountCents: tx.amountCents,
                    currency: tx.accountCurrency,
                    kind: 'posted',
                    isSub: false,
                  });
                }
                for (const occ of scheduled) {
                  previewItems.push({
                    key: `s-${occ.key}`,
                    label: occ.rule.name,
                    amountCents:
                      occ.rule.kind === 'transfer' && !accountFilter
                        ? occ.rule.amountCents
                        : occ.signedAmountCents,
                    currency: occ.rule.accountCurrency,
                    kind: 'scheduled',
                    isSub: Boolean(occ.rule.subscription),
                  });
                }

                const visiblePreview = previewItems.slice(0, 3);
                const extraCount = Math.max(0, previewItems.length - visiblePreview.length);

                return (
                  <button
                    key={isoDate}
                    type="button"
                    data-testid={`calendar-day-${isoDate}`}
                    onClick={() => setSelectedDay(isoDate)}
                    className={`group flex min-h-16 flex-col items-stretch p-1.5 text-left transition-colors sm:min-h-28 sm:p-2 cursor-pointer ${
                      !inMonth
                        ? 'bg-slate-50/70 text-slate-400 dark:bg-slate-950/40 dark:text-slate-600'
                        : 'bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100'
                    } ${
                      isSelected
                        ? 'ring-2 ring-inset ring-emerald-600 dark:ring-emerald-400'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                          isToday
                            ? 'bg-emerald-700 text-white dark:bg-emerald-500 dark:text-slate-950'
                            : inMonth
                              ? 'text-slate-800 dark:text-slate-200'
                              : 'text-slate-400 dark:text-slate-600'
                        }`}
                      >
                        {dayNumber}
                      </span>
                      {isDipWarning && eodProjected !== undefined && (
                        <span
                          title={t('calendar.projectedBalanceTooltip', {
                            amount: formatCents(eodProjected, locale, projection.currency),
                          })}
                          className={`hidden rounded px-1 py-0.5 text-[9px] font-semibold tabular-nums lg:inline ${
                            eodProjected < 0
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          }`}
                        >
                          {formatCents(eodProjected, locale, projection.currency)}
                        </span>
                      )}
                    </div>

                    {/* Mobile compact dot summary */}
                    {totalItems > 0 && (
                      <div className="mt-auto flex flex-wrap items-center gap-1 pt-1 sm:hidden">
                        {posted.length > 0 && (
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                        )}
                        {scheduled.length > 0 && (
                          <span className="h-1.5 w-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                        )}
                        <span className="text-[10px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
                          {totalItems}
                        </span>
                      </div>
                    )}

                    {/* Desktop item pills */}
                    <div className="mt-1 hidden space-y-1 sm:block">
                      {visiblePreview.map((item) => (
                        <div
                          key={item.key}
                          className={`flex items-center justify-between gap-1 truncate rounded px-1.5 py-0.5 text-[11px] leading-tight ${
                            item.kind === 'scheduled'
                              ? 'border border-dashed border-indigo-300 bg-indigo-50/80 text-indigo-950 dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-200'
                              : item.amountCents > 0
                                ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-1 truncate">
                            {item.isSub && (
                              <Repeat className="h-2.5 w-2.5 shrink-0 opacity-75" aria-hidden="true" />
                            )}
                            <span className="truncate">{item.label}</span>
                          </span>
                          <span className="shrink-0 font-medium tabular-nums">
                            {formatCents(item.amountCents, locale, item.currency)}
                          </span>
                        </div>
                      ))}
                      {extraCount > 0 && (
                        <div className="px-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          {t('calendar.moreItems', { count: extraCount })}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Day Detail Panel */}
            <div
              data-testid="calendar-day-detail"
              className="border-t border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {selectedDay}
                  </h3>
                  {selectedDayProjectedBalance !== undefined && selectedDay >= today && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                        selectedDayProjectedBalance < 0
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                          : selectedDayProjectedBalance < thresholdCents
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                            : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      }`}
                    >
                      {t('calendar.projectedEod', {
                        amount: formatCents(
                          selectedDayProjectedBalance,
                          locale,
                          projection.currency,
                        ),
                      })}
                    </span>
                  )}
                </div>

                {canEdit && accounts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openCreateModal(selectedDay)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('calendar.addOnDate')}</span>
                  </button>
                )}
              </div>

              {selectedDayPosted.length === 0 && selectedDayScheduled.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('calendar.noItemsOnDay')}
                </p>
              ) : (
                <ul className="space-y-2">
                  {selectedDayScheduled.map((occ) => (
                    <li
                      key={occ.key}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-indigo-300 bg-white p-3 dark:border-indigo-800 dark:bg-slate-900"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                            {occ.rule.name}
                          </span>
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                            {t('calendar.scheduledBadge')}
                          </span>
                          {occ.rule.subscription && (
                            <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                              {t('subscriptions.badge')}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {occ.rule.accountName} · {formatRuleCategory(occ.rule)} ·{' '}
                          {formatRuleFrequency(occ.rule)}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-sm font-semibold tabular-nums ${
                            occ.rule.kind === 'income'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {formatCents(
                            occ.rule.kind === 'expense'
                              ? -occ.rule.amountCents
                              : occ.rule.amountCents,
                            locale,
                            occ.rule.accountCurrency,
                          )}
                        </span>
                        {canEdit && occ.isNextDue && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              data-testid={`day-post-${occ.rule.name}`}
                              disabled={busyRuleId === occ.rule.id}
                              onClick={() => handlePost(occ.rule)}
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{t('recurring.markPaid')}</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              data-testid={`day-skip-${occ.rule.name}`}
                              disabled={busyRuleId === occ.rule.id}
                              onClick={() => handleSkip(occ.rule)}
                            >
                              <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{t('recurring.skip')}</span>
                            </Button>
                          </>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            aria-label={t('common.edit')}
                            onClick={() => openEditModal(occ.rule)}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </li>
                  ))}

                  {selectedDayPosted.map((tx) => {
                    const label = tx.transferAccountName
                      ? tx.amountCents < 0
                        ? t('ledger.transferTo', { account: tx.transferAccountName })
                        : t('ledger.transferFrom', { account: tx.transferAccountName })
                      : (tx.payeeName ?? tx.memo ?? t('ledger.uncategorized'));
                    return (
                      <li
                        key={tx.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                              {label}
                            </span>
                            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                              {t('calendar.postedBadge')}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {tx.accountName}
                            {tx.memo ? ` · ${tx.memo}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span
                            className={`text-sm font-semibold tabular-nums ${
                              tx.amountCents > 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {formatCents(tx.amountCents, locale, tx.accountCurrency)}
                          </span>
                          <Link
                            href={`/ledger?from=${tx.date}&to=${tx.date}`}
                            className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                          >
                            {t('nav.ledger')}
                          </Link>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        ) : (
          /* Agenda View */
          <div data-testid="calendar-agenda-list" className="divide-y divide-slate-100 p-4 dark:divide-slate-800">
            {agendaDates.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                {t('calendar.agendaEmpty')}
              </p>
            ) : (
              agendaDates.map((d) => {
                const posted = postedByDate.get(d) ?? [];
                const scheduled = scheduledByDate.get(d) ?? [];
                return (
                  <div key={d} className="py-3 first:pt-0 last:pb-0">
                    <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-400">
                      <span>
                        {d} {d === today ? `· ${t('calendar.today')}` : ''}
                      </span>
                      {dayProjectedBalanceMap.get(d) !== undefined && d >= today && (
                        <span className="tabular-nums">
                          {t('calendar.projectedEod', {
                            amount: formatCents(
                              dayProjectedBalanceMap.get(d)!,
                              locale,
                              projection.currency,
                            ),
                          })}
                        </span>
                      )}
                    </div>
                    <ul className="space-y-1.5">
                      {scheduled.map((occ) => (
                        <li
                          key={occ.key}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-indigo-300 bg-indigo-50/40 px-3 py-2 text-sm dark:border-indigo-800 dark:bg-indigo-950/30"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {occ.rule.name}
                            </span>
                            <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                              {occ.rule.accountName} · {formatRuleFrequency(occ.rule)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold tabular-nums">
                              {formatCents(
                                occ.rule.kind === 'expense'
                                  ? -occ.rule.amountCents
                                  : occ.rule.amountCents,
                                locale,
                                occ.rule.accountCurrency,
                              )}
                            </span>
                            {canEdit && occ.isNextDue && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={busyRuleId === occ.rule.id}
                                  onClick={() => handlePost(occ.rule)}
                                >
                                  {t('recurring.markPaid')}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={busyRuleId === occ.rule.id}
                                  onClick={() => handleSkip(occ.rule)}
                                >
                                  {t('recurring.skip')}
                                </Button>
                              </>
                            )}
                          </div>
                        </li>
                      ))}
                      {posted.map((tx) => (
                        <li
                          key={tx.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-900"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {tx.transferAccountName
                                ? tx.amountCents < 0
                                  ? t('ledger.transferTo', { account: tx.transferAccountName })
                                  : t('ledger.transferFrom', { account: tx.transferAccountName })
                                : (tx.payeeName ?? tx.memo ?? t('ledger.uncategorized'))}
                            </span>
                            <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                              {tx.accountName}
                            </span>
                          </div>
                          <span
                            className={`font-semibold tabular-nums ${
                              tx.amountCents > 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {formatCents(tx.amountCents, locale, tx.accountCurrency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>

      {/* 30 / 60 / 90 / 365-Day Projected Balances */}
      <section
        data-testid="projected-balances-section"
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('calendar.projectionTitle')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t('calendar.projectionSubtitle', { days: horizon })}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Horizon switcher */}
            <div className="inline-flex rounded-md border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-950">
              {PROJECTION_HORIZONS.map((days) => (
                <button
                  key={days}
                  type="button"
                  data-testid={`horizon-${days}`}
                  onClick={() => setHorizon(days)}
                  className={`rounded px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    horizon === days
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t('calendar.horizonDays', { days })}
                </button>
              ))}
            </div>

            {/* Persisted user low-balance warning threshold */}
            <form onSubmit={handleSaveThreshold} className="flex items-center gap-1.5">
              <label
                htmlFor="low-balance-threshold"
                className="text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                {t('calendar.lowBalanceThresholdLabel')}
              </label>
              <input
                id="low-balance-threshold"
                type="text"
                inputMode="decimal"
                data-testid="low-balance-threshold-input"
                value={thresholdInput}
                onChange={(e) => {
                  setThresholdInput(e.target.value);
                  setThresholdSaved(false);
                }}
                className="h-8 w-24 rounded-md border border-slate-300 bg-white px-2 text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <Button
                type="submit"
                size="sm"
                variant="outline"
                data-testid="low-balance-threshold-save"
                disabled={thresholdSaving}
              >
                {t('common.save')}
              </Button>
              {thresholdSaved && (
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {t('userMenu.displayNameSaved')}
                </span>
              )}
              {thresholdError && (
                <span className="text-xs font-medium text-rose-700 dark:text-rose-400">
                  {thresholdError}
                </span>
              )}
            </form>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {t('calendar.currentBalance')}
            </div>
            <div
              data-testid="projection-current-balance"
              className="mt-1 text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100"
            >
              {formatCents(projection.currentBalanceCents, locale, projection.currency)}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {t('calendar.projectedEndBalance', { days: horizon })}
            </div>
            <div
              data-testid="projection-end-balance"
              className={`mt-1 text-lg font-semibold tabular-nums ${
                projection.projectedEndCents < 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {formatCents(projection.projectedEndCents, locale, projection.currency)}
            </div>
            <div className="mt-0.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              {projection.scheduledNetCents >= 0 ? '+' : ''}
              {formatCents(projection.scheduledNetCents, locale, projection.currency)}
            </div>
          </div>

          <div
            data-testid="projection-lowest-card"
            className={`rounded-lg border p-3.5 ${
              projection.status === 'negative'
                ? 'border-rose-300 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/30'
                : projection.status === 'low'
                  ? 'border-amber-300 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30'
                  : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span>{t('calendar.lowestProjected')}</span>
              <span
                data-testid="projection-status-badge"
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  projection.status === 'negative'
                    ? 'bg-rose-200 text-rose-900 dark:bg-rose-900 dark:text-rose-200'
                    : projection.status === 'low'
                      ? 'bg-amber-200 text-amber-900 dark:bg-amber-900 dark:text-amber-200'
                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                }`}
              >
                {t(`calendar.warningStatus.${projection.status}`)}
              </span>
            </div>
            <div
              data-testid="projection-lowest-balance"
              className={`mt-1 text-lg font-semibold tabular-nums ${
                projection.status === 'negative'
                  ? 'text-rose-700 dark:text-rose-400'
                  : projection.status === 'low'
                    ? 'text-amber-800 dark:text-amber-300'
                    : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {formatCents(projection.lowestBalanceCents, locale, projection.currency)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {projection.lowestBalanceDate}
            </div>
          </div>
        </div>

        {/* SVG Balance Curve */}
        <ProjectionChart
          points={projection.points}
          currency={projection.currency}
          locale={locale}
          lowBalanceThresholdCents={thresholdCents}
          status={projection.status}
        />

        {/* Per-Account Projection Breakdown Table */}
        {projection.perAccount.length > 0 && (
          <div className="overflow-x-auto">
            <table
              data-testid="projection-accounts-table"
              className="w-full text-left text-xs sm:text-sm"
            >
              <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="py-2 pr-3 font-semibold">{t('ledger.colAccount')}</th>
                  <th className="px-3 py-2 text-right font-semibold">
                    {t('calendar.colCurrent')}
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">
                    {t('calendar.colScheduledNet')}
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">
                    {t('calendar.colProjectedEnd')}
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">
                    {t('calendar.colLowest')}
                  </th>
                  <th className="pl-3 py-2 text-right font-semibold">{t('calendar.colStatus')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {projection.perAccount.map((acc) => {
                  const selected = accountFilter === acc.accountId;
                  return (
                    <tr
                      key={acc.accountId}
                      onClick={() => setAccountFilter(selected ? '' : acc.accountId)}
                      className={`cursor-pointer transition-colors ${
                        selected
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                        {acc.accountName}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {formatCents(acc.currentBalanceCents, locale, acc.currency)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right tabular-nums ${
                          acc.scheduledNetCents < 0
                            ? 'text-rose-700 dark:text-rose-400'
                            : acc.scheduledNetCents > 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {acc.scheduledNetCents >= 0 ? '+' : ''}
                        {formatCents(acc.scheduledNetCents, locale, acc.currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCents(acc.projectedEndCents, locale, acc.currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        <div
                          className={
                            acc.status === 'negative'
                              ? 'font-semibold text-rose-700 dark:text-rose-400'
                              : acc.status === 'low'
                                ? 'font-semibold text-amber-700 dark:text-amber-400'
                                : 'text-slate-700 dark:text-slate-300'
                          }
                        >
                          {formatCents(acc.lowestBalanceCents, locale, acc.currency)}
                        </div>
                        <div className="text-[10px] text-slate-400">{acc.lowestBalanceDate}</div>
                      </td>
                      <td className="pl-3 py-2.5 text-right">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            acc.status === 'negative'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                              : acc.status === 'low'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {t(`calendar.warningStatus.${acc.status}`)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Scheduled Rules Directory */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t('calendar.rulesListTitle')}
          </h2>

          <div className="inline-flex rounded-md border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-950">
            {(['active', 'paused', 'cancelled', 'all'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setRuleStatusFilter(st)}
                className={`rounded px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  ruleStatusFilter === st
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {st === 'all' ? t('subscriptions.filterAll') : t(`recurring.statuses.${st}`)}
              </button>
            ))}
          </div>
        </div>

        {visibleManagedRules.length === 0 ? (
          <p className="py-4 text-sm text-slate-500 dark:text-slate-400">
            {t('calendar.rulesEmpty')}
          </p>
        ) : (
          <ul
            data-testid="calendar-rules-list"
            className="divide-y divide-slate-100 dark:divide-slate-800"
          >
            {visibleManagedRules.map((rule) => (
              <li
                key={rule.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                      {rule.name}
                    </span>
                    {rule.subscription && (
                      <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                        {t('subscriptions.badge')}
                      </span>
                    )}
                    {rule.status !== 'active' && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {t(`recurring.statuses.${rule.status}`)}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {rule.accountName} · {formatRuleCategory(rule)} · {formatRuleFrequency(rule)} ·{' '}
                    {t('recurring.nextDueShort', { date: rule.nextDueDate })}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`font-semibold tabular-nums ${
                      rule.kind === 'income'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {formatCents(
                      rule.kind === 'expense' ? -rule.amountCents : rule.amountCents,
                      locale,
                      rule.accountCurrency,
                    )}
                  </span>

                  {canEdit && (
                    <>
                      {rule.status === 'active' ? (
                        <button
                          type="button"
                          title={t('recurring.pause')}
                          disabled={busyRuleId === rule.id}
                          onClick={() => handleToggleStatus(rule, 'paused')}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
                        >
                          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          title={t('recurring.resume')}
                          disabled={busyRuleId === rule.id}
                          onClick={() => handleToggleStatus(rule, 'active')}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-emerald-400 cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        title={t('common.edit')}
                        onClick={() => openEditModal(rule)}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        title={t('common.delete')}
                        disabled={busyRuleId === rule.id}
                        onClick={() => handleDeleteRule(rule)}
                        className="rounded p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700 dark:text-slate-400 dark:hover:bg-rose-950/60 dark:hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <RecurringRuleModal
        key={editingRule ? editingRule.id : `new-${modalDefaultDate}-${modalOpen}`}
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={() => router.refresh()}
        accounts={accounts}
        categories={categories}
        payees={payees}
        locale={locale}
        currency={workspaceCurrency}
        defaultDate={modalDefaultDate}
        defaultSubscription={false}
        initialRule={editingRule}
      />
    </div>
  );
}
