import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { AppShell } from '@/components/app-shell';
import { getAuthMode } from '@/lib/auth/config';
import { getCurrentUser } from '@/lib/auth/current-user';
import { listAccountGoalAllocationsMap } from '@/lib/budgets/service';
import { listAccountsWithBalances } from '@/lib/ledger/transactions';
import type { SupportedLocale } from '@/lib/money';
import { isThemeMode, THEME_COOKIE_NAME, type ThemeMode } from '@/lib/theme';

export const dynamic = 'force-dynamic';

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getCurrentUser();
  if (!ctx) {
    redirect('/login');
  }

  const [locale, cookieStore, accounts] = await Promise.all([
    getLocale() as Promise<SupportedLocale>,
    cookies(),
    ctx.activeWorkspace
      ? listAccountsWithBalances(ctx.activeWorkspace.id, false)
      : Promise.resolve([]),
  ]);

  const allocationsMap = ctx.activeWorkspace
    ? await listAccountGoalAllocationsMap(ctx.activeWorkspace.id, accounts)
    : new Map();

  const rawTheme = cookieStore.get(THEME_COOKIE_NAME)?.value;
  const theme: ThemeMode = isThemeMode(rawTheme) ? rawTheme : 'system';

  return (
    <AppShell
      displayName={ctx.displayName}
      preferredName={ctx.user.preferredName}
      accountName={ctx.user.name}
      userEmail={ctx.user.email}
      workspaces={ctx.workspaces.map((ws) => ({
        id: ws.id,
        name: ws.name,
        type: ws.type,
        role: ws.role,
      }))}
      activeWorkspaceId={ctx.activeWorkspace?.id ?? ''}
      workspaceCurrency={ctx.activeWorkspace?.currency ?? 'EUR'}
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
        };
      })}
      locale={locale}
      theme={theme}
      authMode={getAuthMode()}
    >
      {children}
    </AppShell>
  );
}
