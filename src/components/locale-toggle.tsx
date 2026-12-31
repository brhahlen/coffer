'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { cn } from '@/lib/utils';

export function LocaleToggle() {
  const locale = useLocale();
  const t = useTranslations('locale');
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  async function selectLocale(nextLocale: 'nl' | 'en') {
    if (nextLocale === locale) return;
    await fetch('/api/locale', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locale: nextLocale }),
    });
    startTransition(() => {
      router.refresh();
    });
  }

  return (
    <div
      role="group"
      aria-label={t('label')}
      className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 p-0.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
    >
      {(['nl', 'en'] as const).map((code) => {
        const active = locale === code;
        return (
          <button
            key={code}
            type="button"
            disabled={isPending}
            aria-pressed={active}
            data-testid={`locale-toggle-${code}`}
            onClick={() => selectLocale(code)}
            className={cn(
              'rounded px-2 py-1 transition-colors cursor-pointer',
              active
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
            )}
          >
            {t(code)}
          </button>
        );
      })}
    </div>
  );
}
