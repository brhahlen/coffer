'use client';

import { ChevronDown, LogOut, Monitor, Moon, Sun, User } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { SupportedLocale } from '@/lib/money';
import type { ThemeMode } from '@/lib/theme';

interface UserMenuProps {
  displayName: string;
  preferredName: string | null;
  accountName: string;
  userEmail: string;
  initialTheme: ThemeMode;
}

function applyThemeToDom(mode: ThemeMode): void {
  const root = document.documentElement;
  if (mode === 'dark') {
    root.classList.add('dark');
  } else if (mode === 'light') {
    root.classList.remove('dark');
  } else {
    root.classList.toggle('dark', window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
}

export function UserMenu({
  displayName,
  preferredName,
  accountName,
  userEmail,
  initialTheme,
}: UserMenuProps) {
  const router = useRouter();
  const locale = useLocale() as SupportedLocale;
  const t = useTranslations();

  const [open, setOpen] = useState(false);
  const [nameInput, setNameInput] = useState(preferredName ?? '');
  const [theme, setTheme] = useState<ThemeMode>(initialTheme);
  const [savingName, setSavingName] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNameInput(preferredName ?? '');
  }, [preferredName]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  async function handleLocaleChange(next: SupportedLocale) {
    if (next === locale) return;
    const res = await fetch('/api/locale', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locale: next }),
    });
    if (res.ok) {
      router.refresh();
    }
  }

  async function handleThemeChange(next: ThemeMode) {
    setTheme(next);
    applyThemeToDom(next);
    await fetch('/api/theme', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme: next }),
    });
    router.refresh();
  }

  async function handleSaveName(e: React.FormEvent) {
    e.preventDefault();
    setSavingName(true);
    setSavedFlag(false);
    try {
      const res = await fetch('/api/user/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferredName: nameInput }),
      });
      if (res.ok) {
        setSavedFlag(true);
        router.refresh();
      }
    } finally {
      setSavingName(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      router.push('/login');
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('userMenu.menuLabel')}
        data-testid="user-menu-trigger"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
      >
        <User className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
        <span className="max-w-[110px] truncate" data-testid="active-user-banner">
          {displayName}
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          data-testid="user-menu-panel"
          className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="border-b border-slate-100 pb-2.5 dark:border-slate-800">
            <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
              {displayName}
            </div>
            <div className="truncate text-xs text-slate-500 dark:text-slate-400">{userEmail}</div>
          </div>

          {/* Preferred display name */}
          <form
            onSubmit={handleSaveName}
            className="border-b border-slate-100 py-3 space-y-1.5 dark:border-slate-800"
          >
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              {t('userMenu.displayNameLabel')}
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                data-testid="preferred-name-input"
                placeholder={accountName}
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  setSavedFlag(false);
                }}
                className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <Button
                type="submit"
                size="sm"
                disabled={savingName}
                data-testid="preferred-name-save"
              >
                {savedFlag ? t('userMenu.displayNameSaved') : t('common.save')}
              </Button>
            </div>
          </form>

          {/* Language */}
          <div className="flex items-center justify-between border-b border-slate-100 py-2.5 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {t('userMenu.language')}
            </span>
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
              {(['nl', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  data-testid={`locale-toggle-${code}`}
                  onClick={() => handleLocaleChange(code)}
                  className={`rounded px-2 py-1 font-medium cursor-pointer ${
                    locale === code
                      ? 'bg-white text-emerald-800 shadow-xs dark:bg-slate-900 dark:text-emerald-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {t(`locale.${code}`)}
                </button>
              ))}
            </div>
          </div>

          {/* Theme */}
          <div className="flex items-center justify-between border-b border-slate-100 py-2.5 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {t('userMenu.theme')}
            </span>
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
              {(
                [
                  { id: 'system', icon: Monitor, label: t('userMenu.themeSystem') },
                  { id: 'light', icon: Sun, label: t('userMenu.themeLight') },
                  { id: 'dark', icon: Moon, label: t('userMenu.themeDark') },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.label}
                    aria-label={opt.label}
                    data-testid={`theme-toggle-${opt.id}`}
                    onClick={() => handleThemeChange(opt.id)}
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium cursor-pointer ${
                      theme === opt.id
                        ? 'bg-white text-emerald-800 shadow-xs dark:bg-slate-900 dark:text-emerald-400'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sign out */}
          <div className="pt-2">
            <button
              type="button"
              disabled={signingOut}
              data-testid="sign-out-button"
              onClick={handleSignOut}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('auth.signOut')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
