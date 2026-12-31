import { ShieldCheck, Vault } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { DevUserSwitcher } from '@/components/dev-user-switcher';
import { LocaleToggle } from '@/components/locale-toggle';
import { getAuthMode } from '@/lib/auth/config';

export const dynamic = 'force-dynamic';

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const t = await getTranslations();
  const authMode = getAuthMode();
  const { error } = await searchParams;

  const errorMessage =
    error === 'oidc_init'
      ? t('auth.errorOidcInit')
      : error === 'invalid_state'
        ? t('auth.errorInvalidState')
        : error === 'oidc_callback'
          ? t('auth.errorOidcCallback')
          : null;

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 px-4 py-6 dark:bg-[#090d16]">
      <div className="mx-auto flex w-full max-w-md justify-end">
        <LocaleToggle />
      </div>

      <div className="mx-auto flex w-full max-w-md flex-1 items-center justify-center">
        <div className="w-full rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-700 text-white">
              <Vault className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {t('auth.signInTitle')}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('app.tagline')}</p>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200"
            >
              {errorMessage}
            </div>
          )}

          {authMode === 'dev' ? (
            <div className="space-y-4">
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                <span className="font-semibold">{t('auth.devModeBadge')}: </span>
                {t('auth.devModeHint')}
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('auth.switchUser')}
                </span>
                <DevUserSwitcher redirectToHome />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-400">{t('auth.signInSubtitle')}</p>
              <a
                href="/api/auth/login"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-emerald-700 px-4 text-sm font-medium text-white transition-colors hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>{t('auth.signInAuthentik')}</span>
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
