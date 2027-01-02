import {
  ArrowRight,
  BookOpen,
  Landmark,
  PiggyBank,
  Plus,
  ShieldCheck,
  Tags,
  Target,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getCurrentUser } from '@/lib/auth/current-user';
import { hasWorkspaceRole } from '@/lib/auth/workspace';
import { currentYearMonth } from '@/lib/budgets/engine';
import {
  getBudgetMonthSnapshot,
  getSafeToSpendSummary,
  listAccountGoalAllocationsMap,
  listSavingsGoals,
} from '@/lib/budgets/service';
import { listAccountsWithBalances, listTransactions } from '@/lib/ledger/transactions';
import { todayIsoDate } from '@/lib/ledger/validation';
import { formatCents, type SupportedLocale } from '@/lib/money';
import { listRecurringRules, processDueAutoPostRules } from '@/lib/recurring/rules';

export const dynamic = 'force-dynamic';

export default async function OverviewPage() {
  const ctx = await getCurrentUser();
  if (!ctx || !ctx.activeWorkspace) {
    redirect('/login');
  }

  const t = await getTranslations();
  const locale = (await getLocale()) as SupportedLocale;
  const activeWs = ctx.activeWorkspace;
  const canEdit = hasWorkspaceRole(activeWs.role, 'editor');
  const today = todayIsoDate();
  const currentYm = currentYearMonth(today);

  await processDueAutoPostRules(activeWs.id, ctx.user.id, today);

  const [accounts, recentTx, rules, budgetSnapshot] = await Promise.all([
    listAccountsWithBalances(activeWs.id, false),
    listTransactions({ workspaceId: activeWs.id, limit: 5 }),
    listRecurringRules(activeWs.id),
    getBudgetMonthSnapshot(activeWs.id, currentYm, activeWs.currency),
  ]);

  const [activeGoals, allocationsMap] = await Promise.all([
    listSavingsGoals(activeWs.id, today, {
      includeArchived: false,
      preloadedAccounts: accounts,
      preloadedRules: rules,
    }),
    listAccountGoalAllocationsMap(activeWs.id, accounts),
  ]);

  const safeToSpend = await getSafeToSpendSummary(
    activeWs.id,
    today,
    activeWs.currency,
    ctx.user.lowBalanceThresholdCents,
    {
      accounts,
      rules,
      budgetSnapshot,
      goals: activeGoals,
    },
  );

  const totalBalanceCents = accounts.reduce(
    (sum, acc) => (acc.currency === activeWs.currency ? sum + acc.currentBalanceCents : sum),
    0,
  );

  const safeStatusClasses =
    safeToSpend.status === 'negative'
      ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
      : safeToSpend.status === 'low'
        ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300'
        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300';

  const budgetPercentUsed =
    budgetSnapshot.totalAvailableCents > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round((budgetSnapshot.totalSpentCents / budgetSnapshot.totalAvailableCents) * 100),
          ),
        )
      : budgetSnapshot.totalSpentCents > 0
        ? 100
        : 0;

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
            data-testid="welcome-heading"
          >
            {t('overview.welcome', { name: ctx.displayName })}
          </h1>
          <p
            className="mt-1 text-sm text-slate-600 dark:text-slate-400"
            data-testid="active-workspace-subtitle"
          >
            {t('overview.subtitle', { workspace: activeWs.name })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <Link
              href="/ledger"
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 text-sm font-medium text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t('overview.quickAdd')}</span>
            </Link>
          )}
          <Link
            href="/accounts"
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Landmark className="h-4 w-4" aria-hidden="true" />
            <span>{t('overview.manageAccounts')}</span>
          </Link>
          <Link
            href="/organize"
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Tags className="h-4 w-4" aria-hidden="true" />
            <span>{t('overview.manageCategories')}</span>
          </Link>
        </div>
      </section>

      {/* Safe-to-Spend & Total Balance hero strip */}
      <section className="grid gap-4 sm:grid-cols-2">
        <Link
          href="/budgets"
          data-testid="overview-safe-to-spend-card"
          className="group rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-700"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <ShieldCheck
                className="h-4 w-4 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>{t('safeToSpend.title')}</span>
            </div>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${safeStatusClasses}`}>
              {t(`calendar.warningStatus.${safeToSpend.status}`)}
            </span>
          </div>
          <p
            data-testid="overview-safe-to-spend"
            className={`mt-2 text-2xl font-semibold tabular-nums ${
              safeToSpend.safeToSpendCents < 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {formatCents(safeToSpend.safeToSpendCents, locale, safeToSpend.currency)}
          </p>
          <p className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {t('safeToSpend.compactFormula', {
              liquid: formatCents(safeToSpend.liquidBalanceCents, locale, safeToSpend.currency),
              bills: formatCents(safeToSpend.upcomingBillsCents, locale, safeToSpend.currency),
              budgets: formatCents(safeToSpend.unspentBudgetsCents, locale, safeToSpend.currency),
              goals: formatCents(safeToSpend.earmarkedGoalsCents, locale, safeToSpend.currency),
            })}
          </p>
        </Link>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Wallet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            <span>{t('overview.totalBalance')}</span>
          </div>
          <p
            className="mt-2 text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100"
            data-testid="total-balance"
          >
            {formatCents(totalBalanceCents, locale, activeWs.currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t('overview.accountsCount', { count: accounts.length })}
          </p>
        </div>
      </section>

      {/* Active accounts */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('overview.accountsTitle')}
          </h2>
          <Link
            href="/accounts"
            className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
          >
            {t('overview.manageAccounts')}
          </Link>
        </div>
        {accounts.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('overview.accountsEmpty')}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {accounts.map((acc) => {
              const alloc = allocationsMap.get(acc.id);
              const earmarked = alloc?.earmarkedGoalsCents ?? 0;
              const freeCents = alloc?.freeBalanceCents ?? acc.currentBalanceCents;
              return (
                <Link
                  key={acc.id}
                  href={`/ledger?account=${acc.id}`}
                  className="group rounded-lg border border-slate-200 p-3.5 transition-colors hover:border-emerald-300 hover:bg-emerald-50/30 dark:border-slate-800 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/30"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-slate-900 group-hover:text-emerald-900 dark:text-slate-100 dark:group-hover:text-emerald-300">
                      {acc.name}
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {t(`accounts.types.${acc.type}`)}
                    </span>
                  </div>
                  <p
                    className={`mt-2 text-lg font-semibold tabular-nums ${
                      acc.currentBalanceCents < 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {formatCents(acc.currentBalanceCents, locale, acc.currency)}
                  </p>
                  {earmarked > 0 && (
                    <p
                      className={`mt-0.5 text-[11px] tabular-nums ${
                        freeCents < 0
                          ? 'font-medium text-rose-700 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {t('accountsSidebar.freeBalance', {
                        amount: formatCents(freeCents, locale, acc.currency),
                      })}{' '}
                      ·{' '}
                      {t('accountsSidebar.inGoals', {
                        amount: formatCents(earmarked, locale, acc.currency),
                      })}
                    </p>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Budgets & Goals snapshot */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div
          data-testid="overview-budgets-card"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <PiggyBank
                className="h-4 w-4 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('overview.budgetsTitle')}
              </h2>
            </div>
            <Link
              href="/budgets"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              <span>{t('overview.manageBudgets')}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {budgetSnapshot.items.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('overview.budgetsEmpty')}</p>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="tabular-nums text-slate-700 dark:text-slate-300">
                  {t('budgets.spentOf', {
                    spent: formatCents(budgetSnapshot.totalSpentCents, locale, activeWs.currency),
                    available: formatCents(
                      budgetSnapshot.totalAvailableCents,
                      locale,
                      activeWs.currency,
                    ),
                  })}
                </span>
                <span
                  className={`font-semibold tabular-nums ${
                    budgetSnapshot.totalRemainingCents < 0
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {formatCents(budgetSnapshot.totalRemainingCents, locale, activeWs.currency)}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full ${
                    budgetSnapshot.totalRemainingCents < 0
                      ? 'bg-rose-600 dark:bg-rose-500'
                      : budgetPercentUsed >= 80
                        ? 'bg-amber-500 dark:bg-amber-400'
                        : 'bg-emerald-600 dark:bg-emerald-500'
                  }`}
                  style={{ width: `${budgetPercentUsed}%` }}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {budgetSnapshot.overBudgetCount > 0
                  ? t('budgets.overCount', { count: budgetSnapshot.overBudgetCount })
                  : t('overview.budgetsActiveCount', { count: budgetSnapshot.items.length })}
              </p>
            </div>
          )}
        </div>

        <div
          data-testid="overview-goals-card"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Target
                className="h-4 w-4 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('overview.goalsTitle')}
              </h2>
            </div>
            <Link
              href="/budgets?tab=goals"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              <span>{t('overview.manageGoals')}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {activeGoals.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('overview.goalsEmpty')}</p>
          ) : (
            <ul className="space-y-3">
              {activeGoals.slice(0, 3).map((goal) => {
                const currency = goal.accountCurrency ?? activeWs.currency;
                return (
                  <li key={goal.id}>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {goal.name}
                      </span>
                      <span className="shrink-0 tabular-nums text-slate-600 dark:text-slate-400">
                        {formatCents(goal.currentCents, locale, currency)} /{' '}
                        {formatCents(goal.targetAmountCents, locale, currency)}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
                        style={{ width: `${Math.min(100, Math.max(0, goal.percentComplete))}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Recent transactions */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('overview.recentTitle')}
          </h2>
          <Link
            href="/ledger"
            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
          >
            <span>{t('overview.viewAllLedger')}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        {recentTx.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('overview.recentEmpty')}</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {recentTx.map((tx) => {
              const title = tx.transferAccountName
                ? tx.amountCents < 0
                  ? t('ledger.transferTo', { account: tx.transferAccountName })
                  : t('ledger.transferFrom', { account: tx.transferAccountName })
                : (tx.payeeName ?? tx.memo ?? t('ledger.uncategorized'));
              return (
                <li key={tx.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                      {title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {tx.date} · {tx.accountName}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-semibold tabular-nums ${
                      tx.amountCents < 0
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {formatCents(tx.amountCents, locale, tx.accountCurrency)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Your books */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('overview.workspacesTitle')}
            </h2>
          </div>
          <Link
            href="/books"
            className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
          >
            {t('overview.manageWorkspaces')}
          </Link>
        </div>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="workspace-list">
          {ctx.workspaces.map((ws) => (
            <li key={ws.id} className="flex items-center justify-between gap-2 py-1.5">
              <div className="min-w-0">
                <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                  {ws.name}
                </span>
                <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                  {t(`overview.workspaceType.${ws.type}`)}
                </span>
              </div>
              <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                {t(`overview.workspaceRole.${ws.role}`)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
