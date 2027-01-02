import { and, asc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { BudgetsGoalsView } from '@/components/budgets/budgets-goals-view';
import { getDb } from '@/db';
import { categories } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth/current-user';
import { hasWorkspaceRole } from '@/lib/auth/workspace';
import { currentYearMonth, isYearMonth } from '@/lib/budgets/engine';
import {
  getBudgetMonthSnapshot,
  getSafeToSpendSummary,
  listAccountGoalAllocationsMap,
  listSavingsGoals,
} from '@/lib/budgets/service';
import { listAccountsWithBalances } from '@/lib/ledger/transactions';
import { todayIsoDate } from '@/lib/ledger/validation';
import type { SupportedLocale } from '@/lib/money';
import { listRecurringRules, processDueAutoPostRules } from '@/lib/recurring/rules';

export const dynamic = 'force-dynamic';

export default async function BudgetsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; tab?: string }>;
}) {
  const ctx = await getCurrentUser();
  if (!ctx || !ctx.activeWorkspace) {
    redirect('/login');
  }

  const locale = (await getLocale()) as SupportedLocale;
  const params = await searchParams;
  const today = todayIsoDate();
  const currentYm = currentYearMonth(today);
  const selectedMonth = params.month && isYearMonth(params.month) ? params.month : currentYm;
  const initialTab = params.tab === 'goals' ? 'goals' : 'budgets';

  const wsId = ctx.activeWorkspace.id;
  const wsCurrency = ctx.activeWorkspace.currency;
  const db = getDb();

  await processDueAutoPostRules(wsId, ctx.user.id, today);

  const [accounts, expenseCategories, rules, budgetSnapshot] = await Promise.all([
    listAccountsWithBalances(wsId, false),
    db
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.workspaceId, wsId),
          eq(categories.kind, 'expense'),
          eq(categories.isArchived, false),
        ),
      )
      .orderBy(asc(categories.sortOrder), asc(categories.name)),
    listRecurringRules(wsId),
    getBudgetMonthSnapshot(wsId, selectedMonth, wsCurrency),
  ]);

  const [goals, allocationsMap] = await Promise.all([
    listSavingsGoals(wsId, today, {
      includeArchived: true,
      preloadedAccounts: accounts,
      preloadedRules: rules,
    }),
    listAccountGoalAllocationsMap(wsId, accounts),
  ]);

  const safeToSpend = await getSafeToSpendSummary(
    wsId,
    today,
    wsCurrency,
    ctx.user.lowBalanceThresholdCents,
    {
      accounts,
      rules,
      budgetSnapshot: selectedMonth === currentYm ? budgetSnapshot : undefined,
      goals: goals.filter((g) => !g.isArchived),
    },
  );

  return (
    <BudgetsGoalsView
      key={`${wsId}-${selectedMonth}`}
      today={today}
      currentMonth={currentYm}
      selectedMonth={selectedMonth}
      initialTab={initialTab}
      workspaceCurrency={wsCurrency}
      accounts={accounts.map((a) => {
        const alloc = allocationsMap.get(a.id);
        return {
          id: a.id,
          name: a.name,
          type: a.type,
          currency: a.currency,
          currentBalanceCents: a.currentBalanceCents,
          earmarkedGoalsCents: alloc?.earmarkedGoalsCents ?? 0,
          freeBalanceCents: alloc?.freeBalanceCents ?? a.currentBalanceCents,
          activeVirtualGoalCount: alloc?.activeVirtualGoalCount ?? 0,
        };
      })}
      expenseCategories={expenseCategories.map((c) => ({
        id: c.id,
        parentId: c.parentId,
        name: c.name,
        presetKey: c.presetKey,
      }))}
      budgetSnapshot={budgetSnapshot}
      goals={goals}
      safeToSpend={safeToSpend}
      canEdit={hasWorkspaceRole(ctx.activeWorkspace.role, 'editor')}
      locale={locale}
    />
  );
}
