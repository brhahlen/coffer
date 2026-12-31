import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import { PwaRegister } from '@/components/pwa-register';
import { isThemeMode, THEME_COOKIE_NAME, type ThemeMode } from '@/lib/theme';
import './globals.css';

export const metadata: Metadata = {
  title: 'Coffer',
  description: 'Self-hosted personal and household finances',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Coffer',
  },
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/apple-touch-icon.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#047857',
  viewportFit: 'cover',
};

const SYSTEM_THEME_SCRIPT = `(function(){try{if(window.matchMedia('(prefers-color-scheme: dark)').matches){document.documentElement.classList.add('dark');}}catch(e){}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [locale, messages, cookieStore] = await Promise.all([
    getLocale(),
    getMessages(),
    cookies(),
  ]);
  const rawTheme = cookieStore.get(THEME_COOKIE_NAME)?.value;
  const theme: ThemeMode = isThemeMode(rawTheme) ? rawTheme : 'system';

  return (
    <html lang={locale} className={theme === 'dark' ? 'dark' : undefined} suppressHydrationWarning>
      <head>
        {theme === 'system' && (
          <script dangerouslySetInnerHTML={{ __html: SYSTEM_THEME_SCRIPT }} />
        )}
      </head>
      <body className="antialiased">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <PwaRegister />
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
