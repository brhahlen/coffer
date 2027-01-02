'use client';

import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Link2,
  PiggyBank,
  Plus,
  RefreshCw,
  ShieldCheck,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import type { AccountType, RecurrenceFrequency, SavingsGoalMode } from '@/db/schema';
import {
  addMonthsYm,
  parseYearMonth,
  type BudgetMonthItem,
  type BudgetMonthSnapshot,
  type SafeToSpendResult,
} from '@/lib/budgets/engine';
import type { SavingsGoalView } from '@/lib/budgets/service';
import { getCategoryDisplayName } from '@/lib/ledger/presets';
import { formatCents, type SupportedLocale } from '@/lib/money';

export interface BudgetAccountOption {
  id: string;
  name: string;
  type: AccountType;
  currency: string;
  currentBalanceCents: number;
  earmarkedGoalsCents: number;
  freeBalanceCents: number;
  activeVirtualGoalCount: number;
}

export interface BudgetExpenseCategoryOption {
  id: string;
  parentId: string | null;
  name: string;
  presetKey: string | null;
}

export interface GoalExpenseRuleOption {
  id: string;
  name: string;
  amountCents: number;
  normalizedMonthlyCents: number;
  nextDueDate: string;
  frequency: RecurrenceFrequency;
  accountId: string;
  accountName: string;
  accountCurrency: string;
  isSubscription: boolean;
}

interface BudgetsGoalsViewProps {
  today: string;
  currentMonth: string;
  selectedMonth: string;
  initialTab: 'budgets' | 'goals';
  initialFromRuleId: string | null;
  workspaceCurrency: string;
  accounts: BudgetAccountOption[];
  expenseCategories: BudgetExpenseCategoryOption[];
  expenseRules: GoalExpenseRuleOption[];
  budgetSnapshot: BudgetMonthSnapshot;
  goals: SavingsGoalView[];
  safeToSpend: SafeToSpendResult;
  canEdit: boolean;
  locale: SupportedLocale;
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

function formatMonthLabel(ym: string, locale: SupportedLocale): string {
  const { year, month } = parseYearMonth(ym);
  const dt = new Date(Date.UTC(year, month - 1, 1));
  return new Intl.DateTimeFormat(locale === 'nl' ? 'nl-NL' : 'en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function BudgetsGoalsView({
  today,
  currentMonth,
  selectedMonth,
  initialTab,
  initialFromRuleId,
  workspaceCurrency,
  accounts,
  expenseCategories,
  expenseRules,
  budgetSnapshot,
  goals,
  safeToSpend,
  canEdit,
  locale,
}: BudgetsGoalsViewProps) {
  const router = useRouter();
  const t = useTranslations();

  const [tab, setTab] = useState<'budgets' | 'goals'>(initialTab);
  const [showArchivedGoals, setShowArchivedGoals] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Budget modal state
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<BudgetMonthItem | null>(null);
  const [budgetCategoryId, setBudgetCategoryId] = useState('');
  const [budgetAmount, setBudgetAmount] = useState('');
  const [budgetRollover, setBudgetRollover] = useState(false);

  // Goal create/edit modal state
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoalView | null>(null);
  const [goalName, setGoalName] = useState('');
  const [goalMode, setGoalMode] = useState<SavingsGoalMode>('virtual');
  const [goalAccountId, setGoalAccountId] = useState('');
  const [goalRuleId, setGoalRuleId] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalEarmarked, setGoalEarmarked] = useState('0');
  const [goalMonthly, setGoalMonthly] = useState('');
  const [goalTargetDate, setGoalTargetDate] = useState('');
  const [goalNotes, setGoalNotes] = useState('');
  const consumedFromRuleRef = useRef(false);

  // Goal allocate / release modal state
  const [adjustGoal, setAdjustGoal] = useState<{
    goal: SavingsGoalView;
    action: 'allocate' | 'release';
  } | null>(null);
  const [adjustAmount, setAdjustAmount] = useState('');
  const [alsoTransfer, setAlsoTransfer] = useState(false);
  const [transferToAccountId, setTransferToAccountId] = useState('');
  const [transferDate, setTransferDate] = useState(today);
  const [transferMemo, setTransferMemo] = useState('');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const anyModal = budgetModalOpen || goalModalOpen || Boolean(adjustGoal);
    if (!anyModal) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setBudgetModalOpen(false);
        setGoalModalOpen(false);
        setAdjustGoal(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [budgetModalOpen, goalModalOpen, adjustGoal]);

  const categoryOptions = useMemo(() => {
    const parents = expenseCategories.filter((c) => c.parentId === null);
    const parentIds = new Set(parents.map((p) => p.id));
    const childrenByParent = new Map<string, BudgetExpenseCategoryOption[]>();
    const orphans: BudgetExpenseCategoryOption[] = [];
    for (const c of expenseCategories) {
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
  }, [expenseCategories]);

  // Sort savings accounts first in goal account dropdowns
  const sortedAccountsForGoals = useMemo(() => {
    return [...accounts].sort((a, b) => {
      if (a.type === 'savings' && b.type !== 'savings') return -1;
      if (a.type !== 'savings' && b.type === 'savings') return 1;
      return a.name.localeCompare(b.name);
    });
  }, [accounts]);

  // Sort subscriptions first in recurring rule dropdown
  const sortedExpenseRules = useMemo(() => {
    return [...expenseRules].sort((a, b) => {
      if (a.isSubscription && !b.isSubscription) return -1;
      if (!a.isSubscription && b.isSubscription) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [expenseRules]);

  // Auto-open New Goal modal when navigated from /subscriptions?fromRule=<id>
  useEffect(() => {
    if (!canEdit || !initialFromRuleId || consumedFromRuleRef.current) return;
    const rule = expenseRules.find((r) => r.id === initialFromRuleId);
    if (!rule) return;
    consumedFromRuleRef.current = true;
    const savingsDefault = sortedAccountsForGoals.find((a) => a.type === 'savings');
    setEditingGoal(null);
    setGoalName(rule.name);
    setGoalMode('virtual');
    setGoalAccountId(savingsDefault?.id ?? '');
    setGoalRuleId(rule.id);
    setGoalTarget(centsToInput(rule.amountCents, locale));
    setGoalEarmarked('0');
    setGoalMonthly(centsToInput(rule.normalizedMonthlyCents, locale));
    setGoalTargetDate(rule.nextDueDate);
    setGoalNotes('');
    setGoalModalOpen(true);
  }, [canEdit, initialFromRuleId, expenseRules, sortedAccountsForGoals, locale]);

  const activeGoals = useMemo(() => goals.filter((g) => !g.isArchived), [goals]);
  const visibleGoals = showArchivedGoals ? goals : activeGoals;

  const monthlyFundableSummary = useMemo(() => {
    let count = 0;
    let totalCents = 0;
    for (const g of activeGoals) {
      if (g.mode === 'virtual' && g.monthlyContributionCents && g.monthlyContributionCents > 0) {
        count += 1;
        totalCents += g.monthlyContributionCents;
      }
    }
    return { count, totalCents };
  }, [activeGoals]);

  const accountsWithPockets = useMemo(
    () => accounts.filter((a) => a.activeVirtualGoalCount > 0),
    [accounts],
  );

  const goalTotals = useMemo(() => {
    let saved = 0;
    let target = 0;
    for (const g of activeGoals) {
      if (!g.accountCurrency || g.accountCurrency === workspaceCurrency) {
        saved += g.currentCents;
        target += g.targetAmountCents;
      }
    }
    return { saved, target, count: activeGoals.length };
  }, [activeGoals, workspaceCurrency]);

  function switchTab(next: 'budgets' | 'goals') {
    setTab(next);
    const q = new URLSearchParams();
    if (selectedMonth !== currentMonth) q.set('month', selectedMonth);
    if (next === 'goals') q.set('tab', 'goals');
    const qs = q.toString();
    router.replace(qs ? `/budgets?${qs}` : '/budgets', { scroll: false });
  }

  function navigateMonth(nextMonth: string) {
    const q = new URLSearchParams();
    if (nextMonth !== currentMonth) q.set('month', nextMonth);
    if (tab === 'goals') q.set('tab', 'goals');
    const qs = q.toString();
    router.push(qs ? `/budgets?${qs}` : '/budgets');
  }

  function openNewBudgetModal() {
    setError(null);
    setStatusMessage(null);
    setEditingBudget(null);
    const budgetedSet = new Set(budgetSnapshot.items.map((i) => i.categoryId));
    const firstUnbudgeted = expenseCategories.find((c) => !budgetedSet.has(c.id));
    setBudgetCategoryId(firstUnbudgeted?.id ?? expenseCategories[0]?.id ?? '');
    setBudgetAmount('');
    setBudgetRollover(false);
    setBudgetModalOpen(true);
  }

  function openEditBudgetModal(item: BudgetMonthItem) {
    setError(null);
    setStatusMessage(null);
    setEditingBudget(item);
    setBudgetCategoryId(item.categoryId);
    setBudgetAmount(centsToInput(item.budgetedCents, locale));
    setBudgetRollover(item.rollover);
    setBudgetModalOpen(true);
  }

  async function handleSaveBudget(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/budgets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categoryId: budgetCategoryId,
          effectiveMonth: selectedMonth,
          amount: budgetAmount,
          rollover: budgetRollover,
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      setBudgetModalOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteBudget(item: BudgetMonthItem) {
    const label = getCategoryDisplayName(
      { name: item.categoryName, presetKey: item.categoryPresetKey },
      locale,
    );
    if (!window.confirm(t('budgets.deleteConfirm', { category: label }))) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/budgets/${item.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  function openNewGoalModal() {
    setError(null);
    setStatusMessage(null);
    setEditingGoal(null);
    setGoalName('');
    setGoalMode('virtual');
    const savingsDefault = sortedAccountsForGoals.find((a) => a.type === 'savings');
    setGoalAccountId(savingsDefault?.id ?? '');
    setGoalRuleId('');
    setGoalTarget('');
    setGoalEarmarked('0');
    setGoalMonthly('');
    setGoalTargetDate('');
    setGoalNotes('');
    setGoalModalOpen(true);
  }

  function openEditGoalModal(goal: SavingsGoalView) {
    setError(null);
    setStatusMessage(null);
    setEditingGoal(goal);
    setGoalName(goal.name);
    setGoalMode(goal.mode);
    setGoalAccountId(goal.accountId ?? '');
    setGoalRuleId(goal.recurringRuleId ?? '');
    setGoalTarget(centsToInput(goal.targetAmountCents, locale));
    setGoalEarmarked(centsToInput(goal.earmarkedCents, locale));
    setGoalMonthly(
      goal.monthlyContributionCents ? centsToInput(goal.monthlyContributionCents, locale) : '',
    );
    setGoalTargetDate(goal.targetDate ?? '');
    setGoalNotes(goal.notes ?? '');
    setGoalModalOpen(true);
  }

  function handleSelectGoalRule(ruleId: string) {
    setGoalRuleId(ruleId);
    const rule = expenseRules.find((r) => r.id === ruleId);
    if (!rule) return;
    if (!goalName.trim() || !editingGoal) {
      setGoalName(rule.name);
    }
    setGoalTarget(centsToInput(rule.amountCents, locale));
    setGoalMonthly(centsToInput(rule.normalizedMonthlyCents, locale));
    setGoalTargetDate(rule.nextDueDate);
  }

  async function handleSaveGoal(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const payload = {
        name: goalName,
        mode: goalMode,
        accountId: goalAccountId || null,
        recurringRuleId: goalRuleId || null,
        targetAmount: goalTarget,
        earmarked: goalMode === 'virtual' ? goalEarmarked || '0' : undefined,
        monthlyContribution: goalMonthly || null,
        targetDate: goalTargetDate || null,
        notes: goalNotes || null,
      };
      const url = editingGoal ? `/api/goals/${editingGoal.id}` : '/api/goals';
      const method = editingGoal ? 'PATCH' : 'POST';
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
      setGoalModalOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickFundSingle(goal: SavingsGoalView) {
    if (!goal.monthlyContributionCents) return;
    setError(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/goals/${goal.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ earmarkDeltaCents: goal.monthlyContributionCents }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleFundAllMonthly(accountId?: string) {
    setError(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      const res = await fetch('/api/goals/fund-monthly', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(accountId ? { accountId } : {}),
      });
      const data = (await res.json().catch(() => null)) as {
        fundedCount?: number;
        totalAddedCents?: number;
        error?: string;
      } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      if (data?.fundedCount) {
        setStatusMessage(
          t('goals.fundedMonthlyToast', {
            count: data.fundedCount,
            amount: formatCents(data.totalAddedCents ?? 0, locale, workspaceCurrency),
          }),
        );
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  function openAdjustModal(goal: SavingsGoalView, action: 'allocate' | 'release') {
    setError(null);
    setStatusMessage(null);
    setAdjustGoal({ goal, action });
    if (action === 'allocate') {
      setAdjustAmount(
        goal.monthlyContributionCents ? centsToInput(goal.monthlyContributionCents, locale) : '',
      );
    } else {
      setAdjustAmount(centsToInput(goal.earmarkedCents, locale));
    }
    setAlsoTransfer(false);
    // Prefer the exact account billed by a linked recurring rule, then any checking account
    const linkedBillAcc =
      goal.linkedRuleAccountId && goal.linkedRuleAccountId !== goal.accountId
        ? accounts.find(
            (a) =>
              a.id === goal.linkedRuleAccountId &&
              (!goal.accountCurrency || a.currency === goal.accountCurrency),
          )
        : undefined;
    const destDefault =
      linkedBillAcc ??
      accounts.find(
        (a) =>
          a.id !== goal.accountId &&
          (!goal.accountCurrency || a.currency === goal.accountCurrency) &&
          a.type === 'checking',
      ) ??
      accounts.find(
        (a) =>
          a.id !== goal.accountId &&
          (!goal.accountCurrency || a.currency === goal.accountCurrency),
      );
    setTransferToAccountId(destDefault?.id ?? '');
    setTransferDate(today);
    setTransferMemo('');
  }

  async function handleSubmitAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustGoal) return;
    setError(null);
    setBusy(true);
    try {
      if (adjustGoal.action === 'allocate') {
        const res = await fetch(`/api/goals/${adjustGoal.goal.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ earmarkDelta: adjustAmount }),
        });
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        if (!res.ok) {
          setError(data?.error ?? t('common.errorGeneric'));
          return;
        }
      } else {
        const res = await fetch(`/api/goals/${adjustGoal.goal.id}/release`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            amount: adjustAmount,
            transferToAccountId: alsoTransfer ? transferToAccountId || null : null,
            date: transferDate,
            memo: transferMemo || null,
          }),
        });
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        if (!res.ok) {
          setError(data?.error ?? t('common.errorGeneric'));
          return;
        }
      }
      setAdjustGoal(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleArchiveGoal(goal: SavingsGoalView) {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/goals/${goal.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isArchived: !goal.isArchived }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteGoal(goal: SavingsGoalView) {
    if (!window.confirm(t('goals.deleteConfirm', { name: goal.name }))) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/goals/${goal.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const safeStatusClasses =
    safeToSpend.status === 'negative'
      ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
      : safeToSpend.status === 'low'
        ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300'
        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300';

  const transferTargetOptions = adjustGoal
    ? accounts.filter(
        (a) =>
          a.id !== adjustGoal.goal.accountId &&
          (!adjustGoal.goal.accountCurrency || a.currency === adjustGoal.goal.accountCurrency),
      )
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t('budgets.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t('budgets.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!canEdit && (
            <span className="rounded-md bg-slate-100 px-2.5 py-1.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {t('common.readOnlyHint')}
            </span>
          )}
          {canEdit && tab === 'budgets' && (
            <Button
              type="button"
              size="sm"
              disabled={expenseCategories.length === 0}
              onClick={openNewBudgetModal}
              data-testid="open-budget-modal"
            >
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {t('budgets.addButton')}
            </Button>
          )}
          {canEdit && tab === 'goals' && (
            <>
              {monthlyFundableSummary.count > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => handleFundAllMonthly()}
                  data-testid="fund-monthly-goals-btn"
                >
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {t('goals.fundMonthlyButton', {
                    amount: formatCents(
                      monthlyFundableSummary.totalCents,
                      locale,
                      workspaceCurrency,
                    ),
                  })}
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                onClick={openNewGoalModal}
                data-testid="open-goal-modal"
              >
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {t('goals.addButton')}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Safe-to-Spend Hero Card */}
      <section
        data-testid="safe-to-spend-card"
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <ShieldCheck
                className="h-4 w-4 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>{t('safeToSpend.title')}</span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${safeStatusClasses}`}>
                {t(`calendar.warningStatus.${safeToSpend.status}`)}
              </span>
            </div>
            <p
              data-testid="safe-to-spend-amount"
              className={`mt-1.5 text-2xl font-semibold tabular-nums ${
                safeToSpend.safeToSpendCents < 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {formatCents(safeToSpend.safeToSpendCents, locale, safeToSpend.currency)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t('safeToSpend.hint')}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
            <div>
              <div className="text-slate-500 dark:text-slate-400">{t('safeToSpend.liquidCash')}</div>
              <div
                data-testid="safe-to-spend-liquid"
                className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-slate-100"
              >
                {formatCents(safeToSpend.liquidBalanceCents, locale, safeToSpend.currency)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">
                {t('safeToSpend.upcomingBills')}
              </div>
              <div
                data-testid="safe-to-spend-bills"
                className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-slate-100"
              >
                {safeToSpend.upcomingBillsCents > 0 ? '−' : ''}
                {formatCents(safeToSpend.upcomingBillsCents, locale, safeToSpend.currency)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">
                {t('safeToSpend.unspentBudgets')}
              </div>
              <div
                data-testid="safe-to-spend-budgets"
                className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-slate-100"
              >
                {safeToSpend.unspentBudgetsCents > 0 ? '−' : ''}
                {formatCents(safeToSpend.unspentBudgetsCents, locale, safeToSpend.currency)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">
                {t('safeToSpend.earmarkedGoals')}
              </div>
              <div
                data-testid="safe-to-spend-goals"
                className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-slate-100"
              >
                {safeToSpend.earmarkedGoalsCents > 0 ? '−' : ''}
                {formatCents(safeToSpend.earmarkedGoalsCents, locale, safeToSpend.currency)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          {statusMessage}
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          data-testid="budgets-tab"
          onClick={() => switchTab('budgets')}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
            tab === 'budgets'
              ? 'border-emerald-600 text-emerald-800 dark:border-emerald-400 dark:text-emerald-300'
              : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <PiggyBank className="h-4 w-4" aria-hidden="true" />
          <span>{t('budgets.tabBudgets')}</span>
          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {budgetSnapshot.items.length}
          </span>
        </button>

        <button
          type="button"
          data-testid="goals-tab"
          onClick={() => switchTab('goals')}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
            tab === 'goals'
              ? 'border-emerald-600 text-emerald-800 dark:border-emerald-400 dark:text-emerald-300'
              : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Target className="h-4 w-4" aria-hidden="true" />
          <span>{t('budgets.tabGoals')}</span>
          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {activeGoals.length}
          </span>
        </button>
      </div>

      {/* BUDGETS TAB */}
      {tab === 'budgets' && (
        <div className="space-y-4">
          {/* Month Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={t('calendar.prevMonth')}
                data-testid="budget-prev-month"
                onClick={() => navigateMonth(addMonthsYm(selectedMonth, -1))}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </Button>
              <span
                data-testid="budget-month-label"
                className="min-w-[150px] text-center text-sm font-semibold capitalize text-slate-900 dark:text-slate-100"
              >
                {formatMonthLabel(selectedMonth, locale)}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={t('calendar.nextMonth')}
                data-testid="budget-next-month"
                onClick={() => navigateMonth(addMonthsYm(selectedMonth, 1))}
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              {selectedMonth !== currentMonth && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid="budget-this-month"
                  onClick={() => navigateMonth(currentMonth)}
                >
                  {t('budgets.thisMonth')}
                </Button>
              )}
            </div>
          </div>

          {/* Budget KPI Summary */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t('budgets.totalBudgeted')}
              </div>
              <div
                data-testid="budgets-total-available"
                className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100"
              >
                {formatCents(budgetSnapshot.totalAvailableCents, locale, workspaceCurrency)}
              </div>
              {budgetSnapshot.totalRolloverInCents !== 0 && (
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t('budgets.rolloverMeta', {
                    base: formatCents(budgetSnapshot.totalBudgetedCents, locale, workspaceCurrency),
                    rollover: `${budgetSnapshot.totalRolloverInCents > 0 ? '+' : ''}${formatCents(
                      budgetSnapshot.totalRolloverInCents,
                      locale,
                      workspaceCurrency,
                    )}`,
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t('budgets.totalSpent')}
              </div>
              <div
                data-testid="budgets-total-spent"
                className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100"
              >
                {formatCents(budgetSnapshot.totalSpentCents, locale, workspaceCurrency)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>{t('budgets.totalRemaining')}</span>
                {budgetSnapshot.overBudgetCount > 0 && (
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-800 dark:bg-rose-950/70 dark:text-rose-300">
                    {t('budgets.overCount', { count: budgetSnapshot.overBudgetCount })}
                  </span>
                )}
              </div>
              <div
                data-testid="budgets-total-remaining"
                className={`mt-1 text-xl font-semibold tabular-nums ${
                  budgetSnapshot.totalRemainingCents < 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {formatCents(budgetSnapshot.totalRemainingCents, locale, workspaceCurrency)}
              </div>
            </div>
          </div>

          {/* Budget Rows */}
          <section className="rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            {budgetSnapshot.items.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-slate-600 dark:text-slate-400">{t('budgets.empty')}</p>
                {expenseCategories.length === 0 && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {t('budgets.needCategoriesHint')}
                  </p>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {budgetSnapshot.items.map((item) => {
                  const catLabel = getCategoryDisplayName(
                    { name: item.categoryName, presetKey: item.categoryPresetKey },
                    locale,
                  );
                  const parentLabel = item.parentName
                    ? getCategoryDisplayName(
                        { name: item.parentName, presetKey: item.parentPresetKey },
                        locale,
                      )
                    : null;
                  const barWidth = Math.min(100, Math.max(0, item.percentUsed));
                  const barColor =
                    item.status === 'over'
                      ? 'bg-rose-600 dark:bg-rose-500'
                      : item.status === 'warning'
                        ? 'bg-amber-500 dark:bg-amber-400'
                        : 'bg-emerald-600 dark:bg-emerald-500';
                  const remainingColor =
                    item.remainingCents < 0
                      ? 'text-rose-700 dark:text-rose-400'
                      : item.status === 'warning'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400';

                  return (
                    <li
                      key={item.categoryId}
                      data-testid={`budget-row-${catLabel}`}
                      className="p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {catLabel}
                            </span>
                            {parentLabel && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                {parentLabel}
                              </span>
                            )}
                            {item.rollover && (
                              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                                {t('budgets.rolloverBadge')}
                              </span>
                            )}
                            {item.isInherited && (
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {t('budgets.sinceMonth', { month: item.effectiveMonth })}
                              </span>
                            )}
                            {item.coveredByParentBudget && (
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {t('budgets.includedInParent')}
                              </span>
                            )}
                          </div>

                          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className={`h-full rounded-full transition-all ${barColor}`}
                              style={{ width: `${barWidth}%` }}
                            />
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                            <span className="tabular-nums">
                              {t('budgets.spentOf', {
                                spent: formatCents(item.spentCents, locale, workspaceCurrency),
                                available: formatCents(
                                  item.availableCents,
                                  locale,
                                  workspaceCurrency,
                                ),
                              })}
                            </span>
                            <span className="tabular-nums">{item.percentUsed}%</span>
                            {item.rolloverInCents !== 0 && (
                              <span className="tabular-nums">
                                {t('budgets.rolloverInShort', {
                                  amount: `${item.rolloverInCents > 0 ? '+' : ''}${formatCents(
                                    item.rolloverInCents,
                                    locale,
                                    workspaceCurrency,
                                  )}`,
                                })}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {item.remainingCents < 0
                                ? t('budgets.overspent')
                                : t('budgets.remaining')}
                            </div>
                            <div
                              data-testid={`budget-remaining-${catLabel}`}
                              className={`text-sm font-semibold tabular-nums ${remainingColor}`}
                            >
                              {formatCents(
                                item.remainingCents < 0
                                  ? Math.abs(item.remainingCents)
                                  : item.remainingCents,
                                locale,
                                workspaceCurrency,
                              )}
                            </div>
                          </div>

                          {canEdit && (
                            <div className="flex items-center gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => openEditBudgetModal(item)}
                                data-testid={`budget-edit-${catLabel}`}
                              >
                                {t('common.edit')}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={t('common.delete')}
                                disabled={busy}
                                onClick={() => handleDeleteBudget(item)}
                                data-testid={`budget-delete-${catLabel}`}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* GOALS TAB */}
      {tab === 'goals' && (
        <div className="space-y-5">
          {/* Goals KPI Summary */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t('goals.totalSaved')}
              </div>
              <div
                data-testid="goals-total-saved"
                className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100"
              >
                {formatCents(goalTotals.saved, locale, workspaceCurrency)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t('goals.totalTarget')}
              </div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatCents(goalTotals.target, locale, workspaceCurrency)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>{t('goals.activeCountLabel')}</span>
                <label className="inline-flex items-center gap-1.5 font-normal text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showArchivedGoals}
                    onChange={(e) => setShowArchivedGoals(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-700"
                  />
                  <span>{t('common.showArchived')}</span>
                </label>
              </div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {goalTotals.count}
              </div>
            </div>
          </div>

          {/* Account Pockets Breakdown (when virtual goals are assigned to accounts) */}
          {accountsWithPockets.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t('goals.accountPocketsTitle')}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {accountsWithPockets.map((acc) => {
                  const overAllocated = acc.freeBalanceCents < 0;
                  return (
                    <div
                      key={acc.id}
                      data-testid={`goal-account-pocket-${acc.name}`}
                      className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {acc.name}
                        </span>
                        <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatCents(acc.currentBalanceCents, locale, acc.currency)}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500 dark:text-slate-400">
                          {t('goals.earmarkedInAccount', {
                            amount: formatCents(acc.earmarkedGoalsCents, locale, acc.currency),
                          })}
                        </span>
                        <span
                          className={`font-medium tabular-nums ${
                            overAllocated
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {t('goals.freeInAccount', {
                            amount: formatCents(acc.freeBalanceCents, locale, acc.currency),
                          })}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Goal Cards */}
          {visibleGoals.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="text-sm text-slate-600 dark:text-slate-400">{t('goals.empty')}</p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {visibleGoals.map((goal) => {
                const currency = goal.accountCurrency ?? workspaceCurrency;
                const barWidth = Math.min(100, Math.max(0, goal.percentComplete));
                return (
                  <article
                    key={goal.id}
                    data-testid={`goal-card-${goal.name}`}
                    className={`rounded-xl border bg-white p-4 shadow-xs dark:bg-slate-900 ${
                      goal.isArchived
                        ? 'border-slate-200/70 opacity-75 dark:border-slate-800/70'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                            {goal.name}
                          </h3>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {goal.mode === 'linked'
                              ? t('goals.modeLinkedBadge', {
                                  account: goal.accountName ?? '—',
                                })
                              : goal.accountName
                                ? t('goals.modeVirtualAccountBadge', {
                                    account: goal.accountName,
                                  })
                                : t('goals.modeVirtualBookBadge')}
                          </span>
                          {goal.linkedRuleName && (
                            <span
                              data-testid={`goal-linked-rule-${goal.name}`}
                              className="inline-flex items-center gap-1 rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                            >
                              <Link2 className="h-3 w-3" aria-hidden="true" />
                              <span>{t('goals.linkedBillBadge', { name: goal.linkedRuleName })}</span>
                            </span>
                          )}
                          {goal.isReached && (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                              {t('goals.reachedBadge')}
                            </span>
                          )}
                          {goal.isArchived && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                              {t('common.archivedBadge')}
                            </span>
                          )}
                        </div>
                        {goal.notes && (
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {goal.notes}
                          </p>
                        )}
                      </div>

                      <div className="shrink-0 text-right">
                        <div
                          data-testid={`goal-current-${goal.name}`}
                          className="text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100"
                        >
                          {formatCents(goal.currentCents, locale, currency)}
                        </div>
                        <div className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {t('goals.ofTarget', {
                            target: formatCents(goal.targetAmountCents, locale, currency),
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all dark:bg-emerald-500"
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <span className="tabular-nums font-medium">{goal.percentComplete}%</span>
                      <span className="tabular-nums">
                        {goal.isReached
                          ? goal.overTargetCents > 0
                            ? t('goals.overTargetMeta', {
                                amount: formatCents(goal.overTargetCents, locale, currency),
                              })
                            : t('goals.reachedMeta')
                          : t('goals.remainingMeta', {
                              amount: formatCents(goal.remainingCents, locale, currency),
                            })}
                      </span>
                    </div>

                    {/* Pace & ETA details */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                      {goal.targetDate && (
                        <span>
                          {t('goals.targetDateMeta', { date: goal.targetDate })}
                          {goal.monthlyNeededCents !== null && (
                            <span
                              data-testid={`goal-needed-${goal.name}`}
                              className={`ml-1.5 font-medium tabular-nums ${
                                goal.isPastDue
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              ·{' '}
                              {goal.isPastDue
                                ? t('goals.pastDueLabel')
                                : t('goals.monthlyNeededMeta', {
                                    amount: formatCents(goal.monthlyNeededCents, locale, currency),
                                  })}
                            </span>
                          )}
                        </span>
                      )}

                      {goal.effectiveMonthlyPaceCents !== null && !goal.isReached && (
                        <span className="tabular-nums">
                          {t('goals.paceMeta', {
                            amount: formatCents(goal.effectiveMonthlyPaceCents, locale, currency),
                          })}
                          {goal.etaDate && (
                            <span className="ml-1">
                              · {t('goals.etaMeta', { date: goal.etaDate })}
                            </span>
                          )}
                          {goal.onTrack !== null && (
                            <span
                              className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                goal.onTrack
                                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300'
                              }`}
                            >
                              {goal.onTrack ? t('goals.onTrack') : t('goals.behindPace')}
                            </span>
                          )}
                        </span>
                      )}
                    </div>

                    {/* Actions */}
                    {canEdit && (
                      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {goal.mode === 'virtual' && !goal.isArchived && (
                            <>
                              {goal.monthlyContributionCents !== null &&
                                goal.monthlyContributionCents > 0 && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={busy}
                                    onClick={() => handleQuickFundSingle(goal)}
                                    data-testid={`goal-quick-fund-${goal.name}`}
                                  >
                                    +
                                    {formatCents(
                                      goal.monthlyContributionCents,
                                      locale,
                                      currency,
                                    )}
                                  </Button>
                                )}
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onClick={() => openAdjustModal(goal, 'allocate')}
                                data-testid={`goal-allocate-${goal.name}`}
                              >
                                <ArrowDownLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                                {t('goals.allocateButton')}
                              </Button>
                              {goal.earmarkedCents > 0 && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => openAdjustModal(goal, 'release')}
                                  data-testid={`goal-release-${goal.name}`}
                                >
                                  <ArrowUpRight className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                                  {t('goals.releaseButton')}
                                </Button>
                              )}
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditGoalModal(goal)}
                            data-testid={`goal-edit-${goal.name}`}
                          >
                            {t('common.edit')}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => handleToggleArchiveGoal(goal)}
                          >
                            {goal.isArchived ? t('common.unarchive') : t('common.archive')}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={t('common.delete')}
                            disabled={busy}
                            onClick={() => handleDeleteGoal(goal)}
                            data-testid={`goal-delete-${goal.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SET / EDIT BUDGET MODAL */}
      {budgetModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={editingBudget ? t('budgets.editTitle') : t('budgets.addTitle')}
            onClick={() => setBudgetModalOpen(false)}
          >
            <div
              data-testid="budget-modal"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {editingBudget ? t('budgets.editTitle') : t('budgets.addTitle')}
                </h2>
                <button
                  type="button"
                  aria-label={t('common.cancel')}
                  onClick={() => setBudgetModalOpen(false)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={handleSaveBudget} className="space-y-3.5">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('ledger.categoryLabel')}
                  </span>
                  <select
                    required
                    disabled={Boolean(editingBudget)}
                    data-testid="budget-category-select"
                    value={budgetCategoryId}
                    onChange={(e) => setBudgetCategoryId(e.target.value)}
                    className={SELECT_CLASS}
                  >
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
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('budgets.monthlyLimitLabel')} ({workspaceCurrency})
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    data-testid="budget-amount-input"
                    placeholder={t('ledger.amountPlaceholder')}
                    value={budgetAmount}
                    onChange={(e) => setBudgetAmount(e.target.value)}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                  <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                    {t('budgets.effectiveFromHint', {
                      month: formatMonthLabel(selectedMonth, locale),
                    })}
                  </span>
                </label>

                <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 dark:border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="budget-rollover-checkbox"
                    checked={budgetRollover}
                    onChange={(e) => setBudgetRollover(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 dark:border-slate-700"
                  />
                  <span className="text-xs">
                    <span className="block font-medium text-slate-900 dark:text-slate-100">
                      {t('budgets.rolloverLabel')}
                    </span>
                    <span className="block text-slate-500 dark:text-slate-400">
                      {t('budgets.rolloverHint')}
                    </span>
                  </span>
                </label>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setBudgetModalOpen(false)}
                  >
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" disabled={busy} data-testid="budget-submit-button">
                    {busy ? t('common.saving') : t('common.save')}
                  </Button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}

      {/* CREATE / EDIT GOAL MODAL */}
      {goalModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={editingGoal ? t('goals.editTitle') : t('goals.addTitle')}
            onClick={() => setGoalModalOpen(false)}
          >
            <div
              data-testid="goal-modal"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {editingGoal ? t('goals.editTitle') : t('goals.addTitle')}
                </h2>
                <button
                  type="button"
                  aria-label={t('common.cancel')}
                  onClick={() => setGoalModalOpen(false)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={handleSaveGoal} className="space-y-3.5">
                {sortedExpenseRules.length > 0 && (
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('goals.linkedBillLabel')}
                    </span>
                    <select
                      data-testid="goal-rule-select"
                      value={goalRuleId}
                      onChange={(e) => handleSelectGoalRule(e.target.value)}
                      className={SELECT_CLASS}
                    >
                      <option value="">{t('goals.noLinkedBill')}</option>
                      {sortedExpenseRules.map((rule) => (
                        <option key={rule.id} value={rule.id}>
                          {rule.name} ({formatCents(rule.amountCents, locale, rule.accountCurrency)}{' '}
                          · {t(`recurring.frequencies.${rule.frequency}`)})
                        </option>
                      ))}
                    </select>
                    {goalRuleId && (
                      <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                        {t('goals.linkedBillSyncHint')}
                      </span>
                    )}
                  </label>
                )}

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('goals.nameLabel')}
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    data-testid="goal-name-input"
                    placeholder={t('goals.namePlaceholder')}
                    value={goalName}
                    onChange={(e) => setGoalName(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </label>

                <div>
                  <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('goals.modeLabel')}
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-testid="goal-mode-virtual"
                      onClick={() => setGoalMode('virtual')}
                      className={`rounded-md border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                        goalMode === 'virtual'
                          ? 'border-emerald-600 bg-emerald-50 font-medium text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      <span className="block font-semibold">{t('goals.modeVirtualTitle')}</span>
                      <span className="mt-0.5 block text-[11px] opacity-80">
                        {t('goals.modeVirtualHint')}
                      </span>
                    </button>
                    <button
                      type="button"
                      data-testid="goal-mode-linked"
                      onClick={() => {
                        setGoalMode('linked');
                        if (!goalAccountId && sortedAccountsForGoals[0]) {
                          setGoalAccountId(sortedAccountsForGoals[0].id);
                        }
                      }}
                      className={`rounded-md border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                        goalMode === 'linked'
                          ? 'border-emerald-600 bg-emerald-50 font-medium text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      <span className="block font-semibold">{t('goals.modeLinkedTitle')}</span>
                      <span className="mt-0.5 block text-[11px] opacity-80">
                        {t('goals.modeLinkedHint')}
                      </span>
                    </button>
                  </div>
                </div>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {goalMode === 'linked'
                      ? t('goals.linkedAccountLabel')
                      : t('goals.virtualAccountLabel')}
                  </span>
                  <select
                    required={goalMode === 'linked'}
                    data-testid="goal-account-select"
                    value={goalAccountId}
                    onChange={(e) => setGoalAccountId(e.target.value)}
                    className={SELECT_CLASS}
                  >
                    {goalMode === 'virtual' && (
                      <option value="">{t('goals.noSpecificAccount')}</option>
                    )}
                    {sortedAccountsForGoals.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({formatCents(acc.currentBalanceCents, locale, acc.currency)})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('goals.targetAmountLabel')} ({workspaceCurrency})
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      data-testid="goal-target-input"
                      placeholder={t('ledger.amountPlaceholder')}
                      value={goalTarget}
                      onChange={(e) => setGoalTarget(e.target.value)}
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </label>

                  {goalMode === 'virtual' ? (
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t('goals.earmarkedLabel')} ({workspaceCurrency})
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        data-testid="goal-earmarked-input"
                        placeholder={t('ledger.amountPlaceholder')}
                        value={goalEarmarked}
                        onChange={(e) => setGoalEarmarked(e.target.value)}
                        className={`${INPUT_CLASS} tabular-nums`}
                      />
                    </label>
                  ) : (
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t('goals.monthlyPaceLabel')}
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        data-testid="goal-monthly-input"
                        placeholder={t('goals.optionalPlaceholder')}
                        value={goalMonthly}
                        onChange={(e) => setGoalMonthly(e.target.value)}
                        className={`${INPUT_CLASS} tabular-nums`}
                      />
                    </label>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {goalMode === 'virtual' && (
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t('goals.monthlyPaceLabel')}
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        data-testid="goal-monthly-input"
                        placeholder={t('goals.optionalPlaceholder')}
                        value={goalMonthly}
                        onChange={(e) => setGoalMonthly(e.target.value)}
                        className={`${INPUT_CLASS} tabular-nums`}
                      />
                    </label>
                  )}

                  <label className={`block ${goalMode === 'linked' ? 'col-span-2' : ''}`}>
                    <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('goals.targetDateLabel')}
                    </span>
                    <input
                      type="date"
                      data-testid="goal-target-date-input"
                      value={goalTargetDate}
                      onChange={(e) => setGoalTargetDate(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('goals.notesLabel')}
                  </span>
                  <input
                    type="text"
                    maxLength={500}
                    placeholder={t('goals.notesPlaceholder')}
                    value={goalNotes}
                    onChange={(e) => setGoalNotes(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </label>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button type="button" variant="ghost" onClick={() => setGoalModalOpen(false)}>
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" disabled={busy} data-testid="goal-submit-button">
                    {busy ? t('common.saving') : t('common.save')}
                  </Button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}

      {/* ALLOCATE / RELEASE GOAL MODAL */}
      {adjustGoal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={
              adjustGoal.action === 'allocate'
                ? t('goals.allocateModalTitle', { name: adjustGoal.goal.name })
                : t('goals.releaseModalTitle', { name: adjustGoal.goal.name })
            }
            onClick={() => setAdjustGoal(null)}
          >
            <div
              data-testid="goal-adjust-modal"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {adjustGoal.action === 'allocate'
                    ? t('goals.allocateModalTitle', { name: adjustGoal.goal.name })
                    : t('goals.releaseModalTitle', { name: adjustGoal.goal.name })}
                </h2>
                <button
                  type="button"
                  aria-label={t('common.cancel')}
                  onClick={() => setAdjustGoal(null)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={handleSubmitAdjust} className="space-y-3.5">
                <label className="block">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('ledger.amountLabel')} (
                      {adjustGoal.goal.accountCurrency ?? workspaceCurrency})
                    </span>
                    {adjustGoal.action === 'release' && (
                      <button
                        type="button"
                        onClick={() =>
                          setAdjustAmount(centsToInput(adjustGoal.goal.earmarkedCents, locale))
                        }
                        className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                      >
                        {t('goals.fullBalanceShortcut', {
                          amount: formatCents(
                            adjustGoal.goal.earmarkedCents,
                            locale,
                            adjustGoal.goal.accountCurrency ?? workspaceCurrency,
                          ),
                        })}
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    data-testid="goal-adjust-amount-input"
                    placeholder={t('ledger.amountPlaceholder')}
                    value={adjustAmount}
                    onChange={(e) => setAdjustAmount(e.target.value)}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </label>

                {adjustGoal.action === 'release' &&
                  adjustGoal.goal.accountId &&
                  transferTargetOptions.length > 0 && (
                    <div className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          data-testid="goal-release-transfer-checkbox"
                          checked={alsoTransfer}
                          onChange={(e) => setAlsoTransfer(e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 dark:border-slate-700"
                        />
                        <span className="text-xs">
                          <span className="block font-medium text-slate-900 dark:text-slate-100">
                            {t('goals.alsoTransferLabel', {
                              account: adjustGoal.goal.accountName ?? '',
                            })}
                          </span>
                          <span className="block text-slate-500 dark:text-slate-400">
                            {t('goals.alsoTransferHint')}
                          </span>
                        </span>
                      </label>

                      {alsoTransfer && (
                        <div className="space-y-2.5 pt-1">
                          <label className="block">
                            <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                              {t('ledger.toAccountLabel')}
                            </span>
                            <select
                              required
                              data-testid="goal-release-to-account-select"
                              value={transferToAccountId}
                              onChange={(e) => setTransferToAccountId(e.target.value)}
                              className={SELECT_CLASS}
                            >
                              {transferTargetOptions.map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <div className="grid grid-cols-2 gap-2.5">
                            <label className="block">
                              <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                                {t('ledger.dateLabel')}
                              </span>
                              <input
                                type="date"
                                required
                                value={transferDate}
                                onChange={(e) => setTransferDate(e.target.value)}
                                className={INPUT_CLASS}
                              />
                            </label>
                            <label className="block">
                              <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                                {t('ledger.memoLabel')}
                              </span>
                              <input
                                type="text"
                                placeholder={`Goal: ${adjustGoal.goal.name}`}
                                value={transferMemo}
                                onChange={(e) => setTransferMemo(e.target.value)}
                                className={INPUT_CLASS}
                              />
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button type="button" variant="ghost" onClick={() => setAdjustGoal(null)}>
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" disabled={busy} data-testid="goal-adjust-submit-button">
                    {busy
                      ? t('common.saving')
                      : adjustGoal.action === 'allocate'
                        ? t('goals.allocateButton')
                        : alsoTransfer
                          ? t('goals.releaseAndTransferButton')
                          : t('goals.releaseButton')}
                  </Button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
