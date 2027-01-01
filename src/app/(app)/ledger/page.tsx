import { and, asc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { RegisterView } from '@/components/ledger/register-view';
import { getDb } from '@/db';
import { categories, payees, tags } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth/current-user';
import { hasWorkspaceRole } from '@/lib/auth/workspace';
import { listAccountsWithBalances, listTransactions } from '@/lib/ledger/transactions';
import { isIsoDate, isUuid, todayIsoDate } from '@/lib/ledger/validation';
import type { SupportedLocale } from '@/lib/money';
import { processDueAutoPostRules } from '@/lib/recurring/rules';

export const dynamic = 'force-dynamic';

interface LedgerPageProps {
  searchParams: Promise<{
    account?: string;
    tag?: string;
    q?: string;
    from?: string;
    to?: string;
  }>;
}

export default async function LedgerPage({ searchParams }: LedgerPageProps) {
  const ctx = await getCurrentUser();
  if (!ctx || !ctx.activeWorkspace) {
    redirect('/login');
  }

  const sp = await searchParams;
  const accountId = sp.account && isUuid(sp.account) ? sp.account : null;
  const tagId = sp.tag && isUuid(sp.tag) ? sp.tag : null;
  const from = sp.from && isIsoDate(sp.from) ? sp.from : null;
  const to = sp.to && isIsoDate(sp.to) ? sp.to : null;
  const q = sp.q?.trim() || null;

  const locale = (await getLocale()) as SupportedLocale;
  const db = getDb();
  const wsId = ctx.activeWorkspace.id;

  await processDueAutoPostRules(wsId, ctx.user.id);

  const [accounts, catRows, payeeRows, tagRows, transactions] = await Promise.all([
    listAccountsWithBalances(wsId, false),
    db
      .select()
      .from(categories)
      .where(and(eq(categories.workspaceId, wsId), eq(categories.isArchived, false)))
      .orderBy(asc(categories.kind), asc(categories.sortOrder), asc(categories.name)),
    db.select().from(payees).where(eq(payees.workspaceId, wsId)).orderBy(asc(payees.name)),
    db.select().from(tags).where(eq(tags.workspaceId, wsId)).orderBy(asc(tags.name)),
    listTransactions({
      workspaceId: wsId,
      accountId,
      tagId,
      q,
      from,
      to,
      limit: 200,
    }),
  ]);

  return (
    <RegisterView
      key={`${wsId}:${accountId ?? ''}:${tagId ?? ''}`}
      accounts={accounts.map((a) => ({
        id: a.id,
        name: a.name,
        currency: a.currency,
        currentBalanceCents: a.currentBalanceCents,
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
      tags={tagRows.map((tg) => ({
        id: tg.id,
        name: tg.name,
      }))}
      transactions={transactions}
      filters={{
        accountId: accountId ?? '',
        tagId: tagId ?? '',
        q: q ?? '',
        from: from ?? '',
        to: to ?? '',
      }}
      canEdit={hasWorkspaceRole(ctx.activeWorkspace.role, 'editor')}
      locale={locale}
      workspaceCurrency={ctx.activeWorkspace.currency}
      defaultDate={todayIsoDate()}
    />
  );
}
