'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { CategoryKind } from '@/db/schema';
import { getCategoryDisplayName } from '@/lib/ledger/presets';
import type { TransactionListItem } from '@/lib/ledger/transactions';
import { formatCents, parseAmountToCents, type SupportedLocale } from '@/lib/money';

export interface FormAccountOption {
  id: string;
  name: string;
  currency: string;
}

export interface FormCategoryOption {
  id: string;
  parentId: string | null;
  name: string;
  presetKey: string | null;
  kind: CategoryKind;
}

export interface FormPayeeOption {
  id: string;
  name: string;
  defaultCategoryId: string | null;
}

export interface FormTagOption {
  id: string;
  name: string;
}

interface SplitDraft {
  key: string;
  categoryId: string;
  amount: string;
  memo: string;
}

interface TransactionFormProps {
  accounts: FormAccountOption[];
  categories: FormCategoryOption[];
  payees: FormPayeeOption[];
  tags: FormTagOption[];
  defaultDate: string;
  defaultAccountId?: string;
  locale: SupportedLocale;
  currency: string;
  initialTransaction?: TransactionListItem | null;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  testIdPrefix?: string;
  onSaved: () => void;
  onCancel?: () => void;
}

function centsToPlainInput(cents: number, locale: SupportedLocale): string {
  const abs = Math.abs(cents);
  const major = Math.floor(abs / 100);
  const minor = String(abs % 100).padStart(2, '0');
  return `${major}${locale === 'nl' ? ',' : '.'}${minor}`;
}

function tryParsePositiveCents(raw: string): number | null {
  try {
    const parsed = parseAmountToCents(raw);
    return parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function splitTagInput(raw: string): string[] {
  return raw
    .split(',')
    .map((part) => part.trim().replace(/^#+/, ''))
    .filter(Boolean);
}

export function TransactionForm({
  accounts,
  categories,
  payees,
  tags,
  defaultDate,
  defaultAccountId,
  locale,
  currency,
  initialTransaction,
  inputRef,
  testIdPrefix = 'tx-form',
  onSaved,
  onCancel,
}: TransactionFormProps) {
  const t = useTranslations();
  const payeeDatalistId = useId();
  const tagDatalistId = useId();
  const isEditing = Boolean(initialTransaction);
  const isEditingTransfer = Boolean(initialTransaction?.transferGroupId);

  const initialKind: 'expense' | 'income' | 'transfer' = initialTransaction
    ? initialTransaction.transferGroupId
      ? 'transfer'
      : initialTransaction.amountCents < 0
        ? 'expense'
        : 'income'
    : 'expense';

  const initialFromAccount = initialTransaction
    ? initialTransaction.transferGroupId && initialTransaction.amountCents > 0
      ? (initialTransaction.transferAccountId ?? initialTransaction.accountId)
      : initialTransaction.accountId
    : (defaultAccountId || accounts[0]?.id || '');

  const initialToAccount = initialTransaction?.transferGroupId
    ? initialTransaction.amountCents < 0
      ? (initialTransaction.transferAccountId ?? '')
      : initialTransaction.accountId
    : (accounts.find((a) => a.id !== initialFromAccount)?.id ?? '');

  const [kind, setKind] = useState<'expense' | 'income' | 'transfer'>(initialKind);
  const [date, setDate] = useState(initialTransaction?.date ?? defaultDate);
  const [accountId, setAccountId] = useState(initialFromAccount);
  const [toAccountId, setToAccountId] = useState(initialToAccount);
  const [payeeName, setPayeeName] = useState(initialTransaction?.payeeName ?? '');
  const [categoryId, setCategoryId] = useState(
    initialTransaction && initialTransaction.splits.length === 1
      ? (initialTransaction.splits[0].categoryId ?? '')
      : '',
  );
  const [amount, setAmount] = useState(
    initialTransaction ? centsToPlainInput(initialTransaction.amountCents, locale) : '',
  );
  const [memo, setMemo] = useState(initialTransaction?.memo ?? '');
  const [tagsText, setTagsText] = useState(
    initialTransaction?.tags?.map((tg) => tg.name).join(', ') ?? '',
  );
  const [useSplits, setUseSplits] = useState(
    Boolean(
      initialTransaction && !initialTransaction.transferGroupId && initialTransaction.splits.length > 1,
    ),
  );
  const [splits, setSplits] = useState<SplitDraft[]>(() => {
    if (initialTransaction && initialTransaction.splits.length > 1) {
      return initialTransaction.splits.map((s, idx) => ({
        key: `s-${idx}`,
        categoryId: s.categoryId ?? '',
        amount: centsToPlainInput(s.amountCents, locale),
        memo: s.memo ?? '',
      }));
    }
    return [
      { key: 's-0', categoryId: '', amount: '', memo: '' },
      { key: 's-1', categoryId: '', amount: '', memo: '' },
    ];
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const localPayeeRef = useRef<HTMLInputElement>(null);
  const payeeInputRef = inputRef ?? localPayeeRef;
  const amountInputRef = useRef<HTMLInputElement>(null);

  const payeeByNormalized = useMemo(() => {
    const map = new Map<string, FormPayeeOption>();
    for (const p of payees) {
      map.set(p.name.trim().toLowerCase(), p);
    }
    return map;
  }, [payees]);

  const categoryOptions = useMemo(() => {
    const targetKind: CategoryKind = kind === 'income' ? 'income' : 'expense';
    const matching = categories.filter((c) => c.kind === targetKind);
    const parents = matching.filter((c) => c.parentId === null);
    const childrenByParent = new Map<string, FormCategoryOption[]>();
    for (const c of matching) {
      if (c.parentId) {
        const list = childrenByParent.get(c.parentId) ?? [];
        list.push(c);
        childrenByParent.set(c.parentId, list);
      }
    }
    return { parents, childrenByParent };
  }, [categories, kind]);

  const totalCents = tryParsePositiveCents(amount);

  const splitRemainingCents = useMemo(() => {
    if (!useSplits || kind === 'transfer' || totalCents === null) return null;
    let sum = 0;
    for (const row of splits) {
      const val = tryParsePositiveCents(row.amount);
      if (val !== null) sum += val;
    }
    return totalCents - sum;
  }, [useSplits, kind, totalCents, splits]);

  function handlePayeeChange(nextValue: string) {
    setPayeeName(nextValue);
    if (useSplits || kind === 'transfer') return;
    const match = payeeByNormalized.get(nextValue.trim().toLowerCase());
    if (match?.defaultCategoryId) {
      const cat = categories.find((c) => c.id === match.defaultCategoryId);
      if (cat && cat.kind === (kind === 'income' ? 'income' : 'expense')) {
        setCategoryId(match.defaultCategoryId);
      }
    }
  }

  function addSplitRow() {
    setSplits((prev) => [
      ...prev,
      { key: `s-${Date.now()}-${prev.length}`, categoryId: '', amount: '', memo: '' },
    ]);
  }

  function updateSplit(index: number, patch: Partial<SplitDraft>) {
    setSplits((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  }

  function removeSplit(index: number) {
    setSplits((prev) => (prev.length > 2 ? prev.filter((_, idx) => idx !== index) : prev));
  }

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
      </>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (totalCents === null) {
      setError(t('common.errorGeneric'));
      return;
    }

    if (useSplits && kind !== 'transfer' && splitRemainingCents !== 0) {
      setError(
        t('ledger.splitRemaining', {
          amount: formatCents(splitRemainingCents ?? 0, locale, currency),
        }),
      );
      return;
    }

    setBusy(true);
    try {
      const tagNames = splitTagInput(tagsText);
      const payload =
        kind === 'transfer'
          ? {
              kind: 'transfer',
              accountId,
              toAccountId,
              date,
              amountCents: totalCents,
              memo: memo || null,
              tagNames,
            }
          : {
              kind,
              accountId,
              date,
              amountCents: totalCents,
              payeeName: payeeName || null,
              memo: memo || null,
              tagNames,
              ...(useSplits
                ? {
                    splits: splits.map((s) => ({
                      categoryId: s.categoryId || null,
                      amount: s.amount,
                      memo: s.memo || null,
                    })),
                  }
                : { categoryId: categoryId || null }),
            };

      const url = initialTransaction
        ? `/api/transactions/${initialTransaction.id}`
        : '/api/transactions';
      const method = initialTransaction ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }

      if (!isEditing) {
        setPayeeName('');
        setCategoryId('');
        setAmount('');
        setMemo('');
        setTagsText('');
        setUseSplits(false);
        setSplits([
          { key: 's-0', categoryId: '', amount: '', memo: '' },
          { key: 's-1', categoryId: '', amount: '', memo: '' },
        ]);
        setTimeout(() => {
          if (kind === 'transfer') {
            amountInputRef.current?.focus();
          } else {
            payeeInputRef.current?.focus();
          }
        }, 0);
      }

      onSaved();
    } finally {
      setBusy(false);
    }
  }

  const transferDisabled = accounts.length < 2;
  const submitDisabled =
    busy ||
    accounts.length === 0 ||
    (kind === 'transfer' && (transferDisabled || !toAccountId || toAccountId === accountId)) ||
    (useSplits && kind !== 'transfer' && splitRemainingCents !== 0);

  return (
    <form onSubmit={handleSubmit} className="space-y-3" data-testid={testIdPrefix}>
      {/* Segmented type switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800">
          {(['expense', 'income', 'transfer'] as const).map((mode) => {
            const disabled =
              (isEditingTransfer && mode !== 'transfer') ||
              (isEditing && !isEditingTransfer && mode === 'transfer') ||
              (mode === 'transfer' && transferDisabled);
            return (
              <button
                key={mode}
                type="button"
                disabled={disabled}
                data-testid={`${testIdPrefix}-kind-${mode}`}
                onClick={() => {
                  setKind(mode);
                  if (mode === 'transfer') {
                    setUseSplits(false);
                    if (!toAccountId || toAccountId === accountId) {
                      setToAccountId(accounts.find((a) => a.id !== accountId)?.id ?? '');
                    }
                  }
                }}
                className={`rounded-md px-3 py-1.5 transition-colors disabled:opacity-40 cursor-pointer ${
                  kind === mode
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {t(`ledger.kind.${mode}`)}
              </button>
            );
          })}
        </div>

        {kind !== 'transfer' && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-split-toggle`}
            onClick={() => setUseSplits((prev) => !prev)}
            className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
          >
            {useSplits ? t('ledger.singleCategoryToggle') : t('ledger.splitToggle')}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-7">
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
            {t('ledger.dateLabel')}
          </span>
          <input
            type="date"
            required
            data-testid={`${testIdPrefix}-date`}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="mt-0.5 h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </label>

        <label className="block">
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
            {kind === 'transfer' ? t('ledger.fromAccountLabel') : t('ledger.accountLabel')}
          </span>
          <select
            required
            data-testid={`${testIdPrefix}-account`}
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="mt-0.5 h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </select>
        </label>

        {kind === 'transfer' ? (
          <label className="block lg:col-span-2">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
              {t('ledger.toAccountLabel')}
            </span>
            <select
              required
              data-testid={`${testIdPrefix}-to-account`}
              value={toAccountId}
              onChange={(e) => setToAccountId(e.target.value)}
              className="mt-0.5 h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {accounts
                .filter((acc) => acc.id !== accountId)
                .map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
            </select>
          </label>
        ) : (
          <>
            <label className="block">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                {t('ledger.payeeLabel')}
              </span>
              <input
                ref={payeeInputRef}
                type="text"
                list={payeeDatalistId}
                data-testid={`${testIdPrefix}-payee`}
                placeholder={t('ledger.payeePlaceholder')}
                value={payeeName}
                onChange={(e) => handlePayeeChange(e.target.value)}
                className="mt-0.5 h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <datalist id={payeeDatalistId}>
                {payees.map((p) => (
                  <option key={p.id} value={p.name} />
                ))}
              </datalist>
            </label>

            {!useSplits && (
              <label className="block">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  {t('ledger.categoryLabel')}
                </span>
                <select
                  data-testid={`${testIdPrefix}-category`}
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="mt-0.5 h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {renderCategorySelectOptions()}
                </select>
              </label>
            )}
          </>
        )}

        <label className="block">
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
            {t('ledger.amountLabel')} ({currency})
          </span>
          <input
            ref={amountInputRef}
            type="text"
            inputMode="decimal"
            required
            data-testid={`${testIdPrefix}-amount`}
            placeholder={t('ledger.amountPlaceholder')}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="mt-0.5 h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </label>

        <label className="block">
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
            {t('tags.fieldLabel')}
          </span>
          <input
            type="text"
            list={tagDatalistId}
            data-testid={`${testIdPrefix}-tags`}
            placeholder={t('tags.fieldPlaceholder')}
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            className="mt-0.5 h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <datalist id={tagDatalistId}>
            {tags.map((tg) => (
              <option key={tg.id} value={tg.name} />
            ))}
          </datalist>
        </label>

        <label className={useSplits ? 'block lg:col-span-2' : 'block'}>
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
            {t('ledger.memoLabel')}
          </span>
          <input
            type="text"
            data-testid={`${testIdPrefix}-memo`}
            placeholder={t('ledger.memoPlaceholder')}
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            className="mt-0.5 h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </label>
      </div>

      {/* Split rows editor */}
      {useSplits && kind !== 'transfer' && (
        <div
          className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60"
          data-testid={`${testIdPrefix}-splits-panel`}
        >
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {t('ledger.splitToggle')}
            </span>
            {splitRemainingCents !== null && (
              <span
                data-testid={`${testIdPrefix}-split-status`}
                className={
                  splitRemainingCents === 0
                    ? 'font-medium text-emerald-700 dark:text-emerald-400'
                    : 'font-medium text-amber-700 dark:text-amber-400'
                }
              >
                {splitRemainingCents === 0
                  ? t('ledger.splitBalanced')
                  : t('ledger.splitRemaining', {
                      amount: formatCents(splitRemainingCents, locale, currency),
                    })}
              </span>
            )}
          </div>

          {splits.map((row, idx) => (
            <div key={row.key} className="grid gap-2 sm:grid-cols-[1fr_120px_1fr_auto]">
              <select
                aria-label={`${t('ledger.categoryLabel')} ${idx + 1}`}
                data-testid={`${testIdPrefix}-split-category-${idx}`}
                value={row.categoryId}
                onChange={(e) => updateSplit(idx, { categoryId: e.target.value })}
                className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {renderCategorySelectOptions()}
              </select>
              <input
                type="text"
                inputMode="decimal"
                required
                aria-label={`${t('ledger.amountLabel')} ${idx + 1}`}
                data-testid={`${testIdPrefix}-split-amount-${idx}`}
                placeholder={t('ledger.amountPlaceholder')}
                value={row.amount}
                onChange={(e) => updateSplit(idx, { amount: e.target.value })}
                className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                type="text"
                aria-label={`${t('ledger.memoLabel')} ${idx + 1}`}
                placeholder={t('ledger.memoPlaceholder')}
                value={row.memo}
                onChange={(e) => updateSplit(idx, { memo: e.target.value })}
                className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={splits.length <= 2}
                onClick={() => removeSplit(idx)}
                aria-label={t('common.delete')}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          ))}

          <Button type="button" variant="outline" size="sm" onClick={addSplitRow}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('ledger.addSplitRow')}</span>
          </Button>
        </div>
      )}

      <div className="flex items-center justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        )}
        <Button type="submit" disabled={submitDisabled} data-testid={`${testIdPrefix}-submit`}>
          {busy
            ? t('common.saving')
            : isEditing
              ? t('ledger.saveChanges')
              : t('ledger.saveTransaction')}
        </Button>
      </div>
    </form>
  );
}
