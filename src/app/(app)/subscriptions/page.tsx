import { and, asc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { SubscriptionsView } from '@/components/recurring/subscriptions-view';
import { getDb } from '@/db';
import { categories, payees } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth/current-user';
import { hasWorkspaceRole } from '@/lib/auth/workspace';
import { listSavingsGoals } from '@/lib/budgets/service';
import { listAccountsWithBalances } from '@/lib/ledger/transactions';
import { todayIsoDate } from '@/lib/ledger/validation';
import type { SupportedLocale } from '@/lib/money';
import {
  listCrossBookSubscriptionSummaries,
  listRecurringRules,
  processDueAutoPostRules,
} from '@/lib/recurring/rules';

export const dynamic = 'force-dynamic';

export default async function SubscriptionsPage() {
  const ctx = await getCurrentUser();
  if (!ctx || !ctx.activeWorkspace) {
    redirect('/login');
  }

  const locale = (await getLocale()) as SupportedLocale;
  const db = getDb();
  const wsId = ctx.activeWorkspace.id;

  await processDueAutoPostRules(wsId, ctx.user.id);

  const today = todayIsoDate();
  const [accounts, catRows, payeeRows, subscriptions, bookSummaries] = await Promise.all([
    listAccountsWithBalances(wsId, false),
    db
      .select()
      .from(categories)
      .where(and(eq(categories.workspaceId, wsId), eq(categories.isArchived, false)))
      .orderBy(asc(categories.kind), asc(categories.sortOrder), asc(categories.name)),
    db.select().from(payees).where(eq(payees.workspaceId, wsId)).orderBy(asc(payees.name)),
    listRecurringRules(wsId, { subscriptionsOnly: true }),
    listCrossBookSubscriptionSummaries(ctx.workspaces),
  ]);

  const activeGoals = await listSavingsGoals(wsId, today, {
    includeArchived: false,
    preloadedAccounts: accounts,
    preloadedRules: subscriptions,
  });

  const linkedGoalsByRuleId: Record<
    string,
    {
      goalId: string;
      goalName: string;
      currentCents: number;
      targetAmountCents: number;
      percentComplete: number;
      isReached: boolean;
    }
  > = {};
  for (const g of activeGoals) {
    if (g.recurringRuleId && !linkedGoalsByRuleId[g.recurringRuleId]) {
      linkedGoalsByRuleId[g.recurringRuleId] = {
        goalId: g.id,
        goalName: g.name,
        currentCents: g.currentCents,
        targetAmountCents: g.targetAmountCents,
        percentComplete: g.percentComplete,
        isReached: g.isReached,
      };
    }
  }

  return (
    <SubscriptionsView
      key={wsId}
      today={today}
      activeWorkspaceId={wsId}
      activeWorkspaceName={ctx.activeWorkspace.name}
      workspaceCurrency={ctx.activeWorkspace.currency}
      accounts={accounts.map((a) => ({
        id: a.id,
        name: a.name,
        currency: a.currency,
      }))}
      categories={catRows.map((c) => ({
        id: c.id,
        parentId: c.parentId,
        name: c.name,
        presetKey: c.presetKey,
        kind: c.kind,
      }))}
      payees={payeeRows.map((p) => ({
        id: p.id,
        name: p.name,
        defaultCategoryId: p.defaultCategoryId,
      }))}
      subscriptions={subscriptions}
      bookSummaries={bookSummaries}
      linkedGoalsByRuleId={linkedGoalsByRuleId}
      canEdit={hasWorkspaceRole(ctx.activeWorkspace.role, 'editor')}
      locale={locale}
    />
  );
}
