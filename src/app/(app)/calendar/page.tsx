import { and, asc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { CalendarView } from '@/components/recurring/calendar-view';
import { getDb } from '@/db';
import { categories, payees } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth/current-user';
import { hasWorkspaceRole } from '@/lib/auth/workspace';
import { listAccountsWithBalances, listTransactions } from '@/lib/ledger/transactions';
import { isUuid, todayIsoDate } from '@/lib/ledger/validation';
import type { SupportedLocale } from '@/lib/money';
import {
  buildMonthGridDates,
  PROJECTION_HORIZONS,
  type ProjectionHorizon,
} from '@/lib/recurring/engine';
import {
  getBalanceBeforeDateByAccount,
  listRecurringRules,
  processDueAutoPostRules,
} from '@/lib/recurring/rules';

export const dynamic = 'force-dynamic';

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

interface CalendarPageProps {
  searchParams: Promise<{
    month?: string;
    account?: string;
    horizon?: string;
    view?: string;
  }>;
}

export default async function CalendarPage({ searchParams }: CalendarPageProps) {
  const ctx = await getCurrentUser();
  if (!ctx || !ctx.activeWorkspace) {
    redirect('/login');
  }

  const sp = await searchParams;
  const today = todayIsoDate();
  const [todayY, todayM] = today.split('-').map(Number);

  const monthMatch = sp.month ? MONTH_RE.exec(sp.month) : null;
  const year = monthMatch ? Number(monthMatch[1]) : todayY;
  const month = monthMatch ? Number(monthMatch[2]) : todayM;

  const accountId = sp.account && isUuid(sp.account) ? sp.account : '';
  const parsedHorizon = Number(sp.horizon);
  const horizon: ProjectionHorizon = (PROJECTION_HORIZONS as readonly number[]).includes(
    parsedHorizon,
  )
    ? (parsedHorizon as ProjectionHorizon)
    : 30;
  const view: 'month' | 'agenda' = sp.view === 'agenda' ? 'agenda' : 'month';

  // Fetch posted transactions across the exact visible Monday-first calendar grid window
  const gridDates = buildMonthGridDates(year, month);
  const gridStart = gridDates[0];
  const gridEnd = gridDates[gridDates.length - 1];

  const locale = (await getLocale()) as SupportedLocale;
  const db = getDb();
  const wsId = ctx.activeWorkspace.id;

  await processDueAutoPostRules(wsId, ctx.user.id, today);

  const [accounts, catRows, payeeRows, rules, transactions] = await Promise.all([
    listAccountsWithBalances(wsId, false),
    db
      .select()
      .from(categories)
      .where(and(eq(categories.workspaceId, wsId), eq(categories.isArchived, false)))
      .orderBy(asc(categories.kind), asc(categories.sortOrder), asc(categories.name)),
    db.select().from(payees).where(eq(payees.workspaceId, wsId)).orderBy(asc(payees.name)),
    listRecurringRules(wsId),
    listTransactions({
      workspaceId: wsId,
      from: gridStart,
      to: gridEnd,
      limit: 500,
    }),
  ]);

  const balanceBeforeGridByAccount = await getBalanceBeforeDateByAccount(
    wsId,
    accounts,
    gridStart,
  );

  return (
    <CalendarView
      key={`${wsId}:${year}-${month}`}
      year={year}
      month={month}
      today={today}
      accounts={accounts.map((a) => ({
        id: a.id,
        name: a.name,
        currency: a.currency,
        currentBalanceCents: a.currentBalanceCents,
      }))}
      balanceBeforeGridByAccount={balanceBeforeGridByAccount}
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
      rules={rules}
      transactions={transactions}
      initialAccountId={accountId}
      initialHorizon={horizon}
      initialView={view}
      initialLowBalanceThresholdCents={ctx.user.lowBalanceThresholdCents}
      canEdit={hasWorkspaceRole(ctx.activeWorkspace.role, 'editor')}
      locale={locale}
      workspaceCurrency={ctx.activeWorkspace.currency}
    />
  );
}
