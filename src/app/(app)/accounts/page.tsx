import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { AccountsManager } from '@/components/accounts-manager';
import { getCurrentUser } from '@/lib/auth/current-user';
import { hasWorkspaceRole } from '@/lib/auth/workspace';
import { listAccountGoalAllocationsMap } from '@/lib/budgets/service';
import { listAccountsWithBalances } from '@/lib/ledger/transactions';
import { todayIsoDate } from '@/lib/ledger/validation';
import type { SupportedLocale } from '@/lib/money';

export const dynamic = 'force-dynamic';

export default async function AccountsPage() {
  const ctx = await getCurrentUser();
  if (!ctx || !ctx.activeWorkspace) {
    redirect('/login');
  }

  const locale = (await getLocale()) as SupportedLocale;
  const accounts = await listAccountsWithBalances(ctx.activeWorkspace.id, true);
  const allocationsMap = await listAccountGoalAllocationsMap(ctx.activeWorkspace.id, accounts);

  return (
    <AccountsManager
      key={ctx.activeWorkspace.id}
      accounts={accounts.map((a) => {
        const alloc = allocationsMap.get(a.id);
        return {
          id: a.id,
          name: a.name,
          type: a.type,
          currency: a.currency,
          openingBalanceCents: a.openingBalanceCents,
          openingBalanceDate: a.openingBalanceDate,
          currentBalanceCents: a.currentBalanceCents,
          earmarkedGoalsCents: alloc?.earmarkedGoalsCents ?? 0,
          freeBalanceCents: alloc?.freeBalanceCents ?? a.currentBalanceCents,
          isArchived: a.isArchived,
        };
      })}
      workspaceCurrency={ctx.activeWorkspace.currency}
      canEdit={hasWorkspaceRole(ctx.activeWorkspace.role, 'editor')}
      locale={locale}
      defaultDate={todayIsoDate()}
    />
  );
}
