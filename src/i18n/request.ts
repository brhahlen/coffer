import { cookies, headers } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import {
  isSupportedLocale,
  LOCALE_COOKIE_NAME,
  resolveLocaleFromHeader,
  type AppLocale,
} from './config';

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get(LOCALE_COOKIE_NAME)?.value;

  let locale: AppLocale;
  if (isSupportedLocale(cookieLocale)) {
    locale = cookieLocale;
  } else {
    const headerStore = await headers();
    locale = resolveLocaleFromHeader(headerStore.get('accept-language'));
  }

  const messages = (await import(`../../messages/${locale}.json`)).default;

  return {
    locale,
    messages,
  };
});
