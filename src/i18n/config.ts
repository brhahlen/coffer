export const LOCALES = ['nl', 'en'] as const;
export type AppLocale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = 'nl';
export const LOCALE_COOKIE_NAME = 'coffer_locale';

export function isSupportedLocale(value: unknown): value is AppLocale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

export function resolveLocaleFromHeader(acceptLanguage: string | null): AppLocale {
  if (!acceptLanguage) {
    return DEFAULT_LOCALE;
  }

  for (const part of acceptLanguage.split(',')) {
    const tag = part.split(';')[0]?.trim().toLowerCase();
    if (!tag) continue;
    const base = tag.split('-')[0];
    if (isSupportedLocale(base)) {
      return base;
    }
  }

  return DEFAULT_LOCALE;
}
