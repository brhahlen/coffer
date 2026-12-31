import { BookOpen, CheckCircle2, Coins, Shield } from 'lucide-react';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getAuthMode } from '@/lib/auth/config';
import { getCurrentUser } from '@/lib/auth/current-user';
import { formatCents, type SupportedLocale } from '@/lib/money';

export const dynamic = 'force-dynamic';

export default async function OverviewPage() {
  const ctx = await getCurrentUser();
  if (!ctx) {
    redirect('/login');
  }

  const t = await getTranslations('overview');
  const locale = (await getLocale()) as SupportedLocale;
  const authMode = getAuthMode();

  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900" data-testid="welcome-heading">
          {t('welcome', { name: ctx.user.name })}
        </h1>
        <p className="mt-1 text-sm text-slate-600">{t('subtitle')}</p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900">{t('workspacesTitle')}</h2>
        </div>

        {ctx.workspaces.length === 0 ? (
          <p className="text-sm text-slate-500">{t('workspacesEmpty')}</p>
        ) : (
          <ul className="divide-y divide-slate-100" data-testid="workspace-list">
            {ctx.workspaces.map((ws) => (
              <li key={ws.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-slate-900">{ws.name}</div>
                  <div className="text-xs text-slate-500">
                    {t(`workspaceType.${ws.type}`)} · {ws.currency}
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                  {t(`workspaceRole.${ws.role}`)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-slate-900">{t('statusTitle')}</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Shield className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>{t('authModeLabel')}</span>
            </div>
            <p className="mt-2 text-sm font-semibold text-slate-900">
              {authMode === 'oidc' ? t('authModeOidc') : t('authModeDev')}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Coins className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>{t('precisionLabel')}</span>
            </div>
            <p className="mt-2 text-sm font-semibold tabular-nums text-slate-900" data-testid="money-sample">
              {formatCents(123456, locale)}
            </p>
            <p className="mt-1 text-xs text-slate-500">{t('precisionHint')}</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>{t('nextPhaseLabel')}</span>
            </div>
            <p className="mt-2 text-sm font-semibold text-slate-900">{t('nextPhaseValue')}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
