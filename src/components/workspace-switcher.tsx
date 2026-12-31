'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useTransition } from 'react';

export interface WorkspaceOption {
  id: string;
  name: string;
  type: 'personal' | 'shared' | 'kids';
  role: 'owner' | 'editor' | 'viewer';
}

interface WorkspaceSwitcherProps {
  workspaces: WorkspaceOption[];
  activeWorkspaceId: string;
  compact?: boolean;
}

export function WorkspaceSwitcher({
  workspaces,
  activeWorkspaceId,
  compact = false,
}: WorkspaceSwitcherProps) {
  const router = useRouter();
  const t = useTranslations('workspaces');
  const [isPending, startTransition] = useTransition();

  async function handleChange(nextId: string) {
    if (!nextId || nextId === activeWorkspaceId) return;
    const res = await fetch('/api/workspaces/active', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceId: nextId }),
    });
    if (res.ok) {
      startTransition(() => {
        router.refresh();
      });
    }
  }

  return (
    <select
      aria-label={t('switcherLabel')}
      data-testid="workspace-switcher"
      value={activeWorkspaceId}
      disabled={isPending || workspaces.length === 0}
      onChange={(e) => handleChange(e.target.value)}
      className={
        compact
          ? 'w-full truncate rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
          : 'w-full truncate rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
      }
    >
      {workspaces.map((ws) => (
        <option key={ws.id} value={ws.id}>
          {ws.name}
        </option>
      ))}
    </select>
  );
}
