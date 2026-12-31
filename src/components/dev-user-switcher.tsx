'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

interface DevUserSwitcherProps {
  currentEmail?: string;
  redirectToHome?: boolean;
}

const DEV_OPTIONS = [
  { key: 'ben', label: 'Ben', email: 'ben@coffer.local' },
  { key: 'partner', label: 'Partner', email: 'partner@coffer.local' },
] as const;

export function DevUserSwitcher({
  currentEmail,
  redirectToHome = false,
}: DevUserSwitcherProps) {
  const router = useRouter();
  const t = useTranslations('auth');
  const [loadingKey, setLoadingKey] = useState<string | null>(null);

  async function switchTo(userKey: 'ben' | 'partner') {
    setLoadingKey(userKey);
    try {
      const res = await fetch('/api/auth/dev-switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userKey }),
      });
      if (!res.ok) return;
      if (redirectToHome) {
        router.push('/');
      }
      router.refresh();
    } finally {
      setLoadingKey(null);
    }
  }

  return (
    <div className="inline-flex items-center gap-1.5" aria-label={t('switchUser')}>
      {DEV_OPTIONS.map((option) => {
        const isActive = currentEmail === option.email;
        return (
          <Button
            key={option.key}
            type="button"
            size="sm"
            variant={isActive ? 'default' : 'outline'}
            disabled={loadingKey !== null}
            data-testid={`dev-switch-${option.key}`}
            onClick={() => switchTo(option.key)}
          >
            {option.label}
          </Button>
        );
      })}
    </div>
  );
}
