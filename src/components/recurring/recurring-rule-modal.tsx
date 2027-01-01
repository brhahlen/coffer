'use client';

import { Plus, Trash2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import {
  RECURRENCE_FREQUENCIES,
  RECURRING_STATUSES,
  type CategoryKind,
  type RecurrenceFrequency,
  type RecurringKind,
  type RecurringStatus,
} from '@/db/schema';
import { getCategoryDisplayName } from '@/lib/ledger/presets';
import { formatCents, parseAmountToCents, type SupportedLocale } from '@/lib/money';
import type { RecurringRuleListItem } from '@/lib/recurring/rules';

export interface RecurringAccountOption {
  id: string;
  name: string;
  currency: string;
}

export interface RecurringCategoryOption {
  id: string;
  parentId: string | null;
  name: string;
  presetKey: string | null;
  kind: CategoryKind;
}

export interface RecurringPayeeOption {
  id: string;
  name: string;
  defaultCategoryId: string | null;
}

interface SplitDraft {
  key: string;
  categoryId: string;
  amount: string;
  memo: string;
}

interface RecurringRuleModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  accounts: RecurringAccountOption[];
  categories: RecurringCategoryOption[];
  payees: RecurringPayeeOption[];
  locale: SupportedLocale;
  currency: string;
  defaultDate: string;
  defaultSubscription?: boolean;
  initialRule?: RecurringRuleListItem | null;
}

const INPUT_CLASS =
  'h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500';

const SELECT_CLASS =
  'h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

function centsToInput(cents: number, locale: SupportedLocale): string {
  const abs = Math.abs(cents);
  const major = Math.floor(abs / 100);
  const minor = String(abs % 100).padStart(2, '0');
  return `${major}${locale === 'nl' ? ',' : '.'}${minor}`;
}

function tryParsePositiveCents(raw: string): number | null {
  try {
    const cents = parseAmountToCents(raw);
    return cents > 0 ? cents : null;
  } catch {
    return null;
  }
}

export function RecurringRuleModal({
  open,
  onClose,
  onSaved,
  accounts,
  categories,
  payees,
  locale,
  currency,
  defaultDate,
  defaultSubscription = false,
  initialRule = null,
}: RecurringRuleModalProps) {
  const t = useTranslations();
  const payeeDatalistId = useId();
  const isEditing = Boolean(initialRule);

  const [kind, setKind] = useState<RecurringKind>(initialRule?.kind ?? 'expense');
  const [name, setName] = useState(initialRule?.name ?? '');
  const [accountId, setAccountId] = useState(initialRule?.accountId ?? accounts[0]?.id ?? '');
  const [toAccountId, setToAccountId] = useState(
    initialRule?.transferAccountId ?? accounts[1]?.id ?? '',
  );
  const [amount, setAmount] = useState(
    initialRule ? centsToInput(initialRule.amountCents, locale) : '',
  );
  const [payeeName, setPayeeName] = useState(initialRule?.payeeName ?? '');
  const [categoryId, setCategoryId] = useState(
    initialRule && initialRule.splits.length === 1 ? (initialRule.splits[0].categoryId ?? '') : '',
  );
  const [useSplits, setUseSplits] = useState(
    Boolean(initialRule && initialRule.splits.length > 1),
  );
  const [splits, setSplits] = useState<SplitDraft[]>(() => {
    if (initialRule && initialRule.splits.length > 1) {
      return initialRule.splits.map((s, idx) => ({
        key: `${idx}-${s.id}`,
        categoryId: s.categoryId ?? '',
        amount: centsToInput(s.amountCents, locale),
        memo: s.memo ?? '',
      }));
    }
    return [
      { key: 'split-0', categoryId: '', amount: '', memo: '' },
      { key: 'split-1', categoryId: '', amount: '', memo: '' },
    ];
  });
  const [frequency, setFrequency] = useState<RecurrenceFrequency>(
    initialRule?.frequency ?? 'monthly',
  );
  const [interval, setInterval] = useState(String(initialRule?.interval ?? 1));
  const [startDate, setStartDate] = useState(initialRule?.startDate ?? defaultDate);
  const [nextDueDate, setNextDueDate] = useState(initialRule?.nextDueDate ?? defaultDate);
  const [nextDueTouched, setNextDueTouched] = useState(Boolean(initialRule));
  const [endDate, setEndDate] = useState(initialRule?.endDate ?? '');
  const [autoPost, setAutoPost] = useState(initialRule?.autoPost ?? false);
  const [status, setStatus] = useState<RecurringStatus>(initialRule?.status ?? 'active');
  const [memo, setMemo] = useState(initialRule?.memo ?? '');

  const [isSubscription, setIsSubscription] = useState(
    initialRule ? Boolean(initialRule.subscription) : defaultSubscription,
  );
  const [providerUrl, setProviderUrl] = useState(initialRule?.subscription?.providerUrl ?? '');
  const [reminderDays, setReminderDays] = useState(
    String(initialRule?.subscription?.reminderDaysBefore ?? 7),
  );
  const [autoRenew, setAutoRenew] = useState(initialRule?.subscription?.autoRenew ?? true);
  const [subNotes, setSubNotes] = useState(initialRule?.subscription?.notes ?? '');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const categoryOptions = useMemo(() => {
    if (kind === 'transfer') {
      return {
        parents: [] as RecurringCategoryOption[],
        childrenByParent: new Map<string, RecurringCategoryOption[]>(),
        orphans: [] as RecurringCategoryOption[],
      };
    }
    const matching = categories.filter((c) => c.kind === kind);
    const parents = matching.filter((c) => c.parentId === null);
    const parentIds = new Set(parents.map((p) => p.id));
    const childrenByParent = new Map<string, RecurringCategoryOption[]>();
    const orphans: RecurringCategoryOption[] = [];
    for (const c of matching) {
      if (c.parentId) {
        if (parentIds.has(c.parentId)) {
          const list = childrenByParent.get(c.parentId) ?? [];
          list.push(c);
          childrenByParent.set(c.parentId, list);
        } else {
          orphans.push(c);
        }
      }
    }
    return { parents, childrenByParent, orphans };
  }, [categories, kind]);

  function renderCategorySelectOptions() {
    return (
      <>
        <option value="">{t('ledger.uncategorized')}</option>
        {categoryOptions.parents.map((parent) => {
          const parentLabel = getCategoryDisplayName(parent, locale);
          const kids = categoryOptions.childrenByParent.get(parent.id) ?? [];
          if (kids.length === 0) {
            return (
              <option key={parent.id} value={parent.id}>
                {parentLabel}
              </option>
            );
          }
          return (
            <optgroup key={parent.id} label={parentLabel}>
              <option value={parent.id}>{parentLabel}</option>
              {kids.map((child) => (
                <option key={child.id} value={child.id}>
                  {getCategoryDisplayName(child, locale)}
                </option>
              ))}
            </optgroup>
          );
        })}
        {categoryOptions.orphans.map((cat) => (
          <option key={cat.id} value={cat.id}>
            {getCategoryDisplayName(cat, locale)}
          </option>
        ))}
      </>
    );
  }

  const totalCents = tryParsePositiveCents(amount);
  const splitSumCents = useMemo(() => {
    if (!useSplits) return 0;
    let sum = 0;
    for (const s of splits) {
      const c = tryParsePositiveCents(s.amount);
      if (c !== null) sum += c;
    }
    return sum;
  }, [splits, useSplits]);

  const splitBalanced = !useSplits || (totalCents !== null && splitSumCents === totalCents);

  function handlePayeeChange(val: string) {
    setPayeeName(val);
    if (!useSplits && !categoryId) {
      const matched = payees.find((p) => p.name.toLowerCase() === val.trim().toLowerCase());
      if (matched?.defaultCategoryId) {
        const cat = categories.find((c) => c.id === matched.defaultCategoryId);
        if (cat && cat.kind === kind) {
          setCategoryId(cat.id);
        }
      }
    }
  }

  function handleStartDateChange(val: string) {
    setStartDate(val);
    if (!nextDueTouched) {
      setNextDueDate(val);
    }
  }

  function handleKindChange(nextKind: RecurringKind) {
    setKind(nextKind);
    if (nextKind === 'transfer') {
      setIsSubscription(false);
      setUseSplits(false);
    } else if (categoryId) {
      const cat = categories.find((c) => c.id === categoryId);
      if (cat && cat.kind !== nextKind) {
        setCategoryId('');
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (totalCents === null) {
      setError(t('recurring.errorAmount'));
      return;
    }
    if (useSplits && !splitBalanced) {
      setError(t('recurring.errorSplitBalance'));
      return;
    }

    const parsedInterval = Number.parseInt(interval, 10);
    if (!Number.isInteger(parsedInterval) || parsedInterval < 1 || parsedInterval > 365) {
      setError(t('recurring.errorInterval'));
      return;
    }

    const sign = kind === 'expense' ? -1 : 1;
    const payload: Record<string, unknown> = {
      name,
      kind,
      accountId,
      toAccountId: kind === 'transfer' ? toAccountId : null,
      amountCents: totalCents,
      payeeName: kind === 'transfer' ? null : payeeName.trim() || null,
      categoryId: kind === 'transfer' || useSplits ? null : categoryId || null,
      splits:
        kind !== 'transfer' && useSplits
          ? splits.map((s) => ({
              categoryId: s.categoryId || null,
              amountCents: (tryParsePositiveCents(s.amount) ?? 0) * sign,
              memo: s.memo.trim() || null,
            }))
          : undefined,
      memo: memo.trim() || null,
      frequency,
      interval: parsedInterval,
      startDate,
      nextDueDate: nextDueDate || startDate,
      endDate: endDate || null,
      autoPost,
      status,
      subscription:
        kind !== 'transfer' && isSubscription
          ? {
              providerUrl: providerUrl.trim() || null,
              reminderDaysBefore: Number.parseInt(reminderDays, 10) || 0,
              autoRenew,
              notes: subNotes.trim() || null,
            }
          : null,
    };

    setBusy(true);
    try {
      const url = isEditing && initialRule ? `/api/recurring/${initialRule.id}` : '/api/recurring';
      const res = await fetch(url, {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={
        isEditing
          ? t('recurring.editTitle')
          : defaultSubscription
            ? t('subscriptions.addTitle')
            : t('recurring.addTitle')
      }
      onClick={onClose}
    >
      <div
        data-testid="recurring-rule-modal"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {isEditing
              ? t('recurring.editTitle')
              : defaultSubscription
                ? t('subscriptions.addTitle')
                : t('recurring.addTitle')}
          </h2>
          <button
            type="button"
            aria-label={t('common.cancel')}
            onClick={onClose}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error && (
            <div
              role="alert"
              className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          {/* Kind toggle */}
          <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(['expense', 'income', 'transfer'] as const).map((k) => (
              <button
                key={k}
                type="button"
                data-testid={`recurring-kind-${k}`}
                onClick={() => handleKindChange(k)}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  kind === k
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {t(`ledger.kind.${k}`)}
              </button>
            ))}
          </div>

          {/* Name & Amount */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('recurring.nameLabel')}
              </label>
              <input
                type="text"
                required
                maxLength={120}
                data-testid="recurring-name-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  isSubscription
                    ? t('subscriptions.namePlaceholder')
                    : t('recurring.namePlaceholder')
                }
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('ledger.amountLabel')} ({currency})
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                data-testid="recurring-amount-input"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={t('ledger.amountPlaceholder')}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
          </div>

          {/* Accounts */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {kind === 'transfer' ? t('ledger.fromAccountLabel') : t('ledger.accountLabel')}
              </label>
              <select
                required
                data-testid="recurring-account-select"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className={SELECT_CLASS}
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>

            {kind === 'transfer' ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('ledger.toAccountLabel')}
                </label>
                <select
                  required
                  data-testid="recurring-to-account-select"
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className={SELECT_CLASS}
                >
                  <option value="">—</option>
                  {accounts
                    .filter((a) => a.id !== accountId)
                    .map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('ledger.payeeLabel')}
                </label>
                <input
                  type="text"
                  list={payeeDatalistId}
                  maxLength={120}
                  data-testid="recurring-payee-input"
                  value={payeeName}
                  onChange={(e) => handlePayeeChange(e.target.value)}
                  placeholder={t('recurring.payeePlaceholder')}
                  className={INPUT_CLASS}
                />
                <datalist id={payeeDatalistId}>
                  {payees.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </div>
            )}
          </div>

          {/* Category / Splits */}
          {kind !== 'transfer' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('ledger.categoryLabel')}
                </label>
                <button
                  type="button"
                  onClick={() => setUseSplits((v) => !v)}
                  className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                >
                  {useSplits ? t('ledger.singleCategoryToggle') : t('ledger.splitToggle')}
                </button>
              </div>

              {!useSplits ? (
                <select
                  data-testid="recurring-category-select"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className={SELECT_CLASS}
                >
                  {renderCategorySelectOptions()}
                </select>
              ) : (
                <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                  {splits.map((s, idx) => (
                    <div key={s.key} className="grid grid-cols-[1fr_110px_auto] items-center gap-2">
                      <select
                        value={s.categoryId}
                        onChange={(e) =>
                          setSplits((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, categoryId: e.target.value } : row,
                            ),
                          )
                        }
                        className={SELECT_CLASS}
                      >
                        {renderCategorySelectOptions()}
                      </select>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={s.amount}
                        onChange={(e) =>
                          setSplits((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, amount: e.target.value } : row,
                            ),
                          )
                        }
                        placeholder="0.00"
                        className={`${INPUT_CLASS} tabular-nums`}
                      />
                      <button
                        type="button"
                        disabled={splits.length <= 2}
                        onClick={() =>
                          setSplits((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded p-1.5 text-slate-400 hover:bg-slate-200 hover:text-rose-600 disabled:opacity-30 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  <div className="flex items-center justify-between pt-1 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setSplits((prev) => [
                          ...prev,
                          { key: `split-${Date.now()}`, categoryId: '', amount: '', memo: '' },
                        ])
                      }
                      className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('ledger.addSplitRow')}</span>
                    </button>
                    {totalCents !== null && (
                      <span
                        className={
                          splitBalanced
                            ? 'font-medium text-emerald-700 dark:text-emerald-400'
                            : 'font-medium text-amber-700 dark:text-amber-400'
                        }
                      >
                        {splitBalanced
                          ? t('ledger.splitBalanced')
                          : t('ledger.splitRemaining', {
                              amount: formatCents(totalCents - splitSumCents, locale, currency),
                            })}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Schedule: Frequency, Interval, Dates */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('recurring.frequencyLabel')}
              </label>
              <select
                data-testid="recurring-frequency-select"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as RecurrenceFrequency)}
                className={SELECT_CLASS}
              >
                {RECURRENCE_FREQUENCIES.map((freq) => (
                  <option key={freq} value={freq}>
                    {t(`recurring.frequencies.${freq}`)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('recurring.intervalLabel')}
              </label>
              <input
                type="number"
                min={1}
                max={365}
                required
                data-testid="recurring-interval-input"
                value={interval}
                onChange={(e) => setInterval(e.target.value)}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('recurring.startDateLabel')}
              </label>
              <input
                type="date"
                required
                data-testid="recurring-start-date-input"
                value={startDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('recurring.nextDueDateLabel')}
              </label>
              <input
                type="date"
                required
                data-testid="recurring-next-due-input"
                value={nextDueDate}
                onChange={(e) => {
                  setNextDueTouched(true);
                  setNextDueDate(e.target.value);
                }}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('recurring.endDateLabel')}
              </label>
              <input
                type="date"
                data-testid="recurring-end-date-input"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          {/* Auto-post option */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
            <label className="flex items-start gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                data-testid="recurring-autopost-checkbox"
                checked={autoPost}
                onChange={(e) => setAutoPost(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <span>
                <span className="block">{t('recurring.autoPostLabel')}</span>
                <span className="mt-0.5 block font-normal text-slate-500 dark:text-slate-400">
                  {t('recurring.autoPostHint')}
                </span>
              </span>
            </label>
          </div>

          {/* Status & Memo */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('recurring.statusLabel')}
              </label>
              <select
                data-testid="recurring-status-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as RecurringStatus)}
                className={SELECT_CLASS}
              >
                {RECURRING_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {t(`recurring.statuses.${st}`)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('ledger.memoLabel')}
              </label>
              <input
                type="text"
                maxLength={500}
                data-testid="recurring-memo-input"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                placeholder={t('ledger.memoPlaceholder')}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          {/* Subscription Extension */}
          {kind !== 'transfer' && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="recurring-is-subscription-checkbox"
                  checked={isSubscription}
                  onChange={(e) => setIsSubscription(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>{t('recurring.trackAsSubscription')}</span>
              </label>

              {isSubscription && (
                <div className="mt-3 space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t('subscriptions.reminderDaysLabel')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={90}
                        data-testid="subscription-reminder-input"
                        value={reminderDays}
                        onChange={(e) => setReminderDays(e.target.value)}
                        className={`${INPUT_CLASS} tabular-nums`}
                      />
                    </div>

                    <div className="flex items-end pb-1.5">
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          data-testid="subscription-autorenew-checkbox"
                          checked={autoRenew}
                          onChange={(e) => setAutoRenew(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                        />
                        <span>{t('subscriptions.autoRenewLabel')}</span>
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('subscriptions.providerUrlLabel')}
                    </label>
                    <input
                      type="url"
                      maxLength={500}
                      data-testid="subscription-url-input"
                      value={providerUrl}
                      onChange={(e) => setProviderUrl(e.target.value)}
                      placeholder="https://example.com/account"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('subscriptions.notesLabel')}
                    </label>
                    <input
                      type="text"
                      maxLength={500}
                      data-testid="subscription-notes-input"
                      value={subNotes}
                      onChange={(e) => setSubNotes(e.target.value)}
                      placeholder={t('subscriptions.notesPlaceholder')}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              data-testid="recurring-submit-button"
              disabled={busy || accounts.length === 0 || (useSplits && !splitBalanced)}
            >
              {busy
                ? t('common.saving')
                : isEditing
                  ? t('ledger.saveChanges')
                  : t('common.save')}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
