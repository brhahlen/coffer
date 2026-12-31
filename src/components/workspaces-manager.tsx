'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { WorkspaceRole, WorkspaceType } from '@/db/schema';

interface WorkspaceRow {
  id: string;
  name: string;
  type: WorkspaceType;
  currency: string;
  role: WorkspaceRole;
}

interface MemberRow {
  userId: string;
  name: string;
  email: string;
  role: WorkspaceRole;
}

interface WorkspacesManagerProps {
  currentUserId: string;
  workspaces: WorkspaceRow[];
  activeWorkspace: WorkspaceRow;
  members: MemberRow[];
}

export function WorkspacesManager({
  currentUserId,
  workspaces,
  activeWorkspace,
  members,
}: WorkspacesManagerProps) {
  const router = useRouter();
  const t = useTranslations();
  const isOwner = activeWorkspace.role === 'owner';

  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<WorkspaceType>('shared');
  const [starterCategories, setStarterCategories] = useState<'none' | 'starter'>('none');
  const [renameValue, setRenameValue] = useState(activeWorkspace.name);
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<WorkspaceRole>('editor');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function switchWorkspace(workspaceId: string) {
    setError(null);
    const res = await fetch('/api/workspaces/active', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceId }),
    });
    if (res.ok) {
      router.refresh();
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/workspaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          type: newType,
          currency: 'EUR',
          starterCategories,
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      setNewName('');
      setStarterCategories('none');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/workspaces/${activeWorkspace.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: renameValue }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/workspaces/${activeWorkspace.id}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: memberEmail, role: memberRole }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      setMemberEmail('');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleRoleChange(userId: string, role: WorkspaceRole) {
    setError(null);
    const res = await fetch(`/api/workspaces/${activeWorkspace.id}/members/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    });
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) {
      setError(data?.error ?? t('common.errorGeneric'));
      return;
    }
    router.refresh();
  }

  async function handleRemoveMember(userId: string) {
    setError(null);
    const res = await fetch(`/api/workspaces/${activeWorkspace.id}/members/${userId}`, {
      method: 'DELETE',
    });
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) {
      setError(data?.error ?? t('common.errorGeneric'));
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {t('workspaces.title')}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t('workspaces.subtitle')}</p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Workspace list */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {workspaces.map((ws) => {
            const isActive = ws.id === activeWorkspace.id;
            return (
              <li key={ws.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {ws.name}
                    </span>
                    {isActive && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                        {t('workspaces.activeBadge')}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {t(`overview.workspaceType.${ws.type}`)} · {ws.currency} ·{' '}
                    {t(`overview.workspaceRole.${ws.role}`)}
                  </div>
                </div>
                {!isActive && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => switchWorkspace(ws.id)}
                  >
                    {t('workspaces.switchButton')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Active workspace settings & members */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {t('workspaces.membersTitle', { workspace: activeWorkspace.name })}
        </h2>

        {isOwner && (
          <form onSubmit={handleRename} className="flex flex-wrap items-end gap-2">
            <label className="flex-1 min-w-[200px]">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('workspaces.renameTitle')}
              </span>
              <input
                type="text"
                required
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
            <Button type="submit" size="sm" disabled={busy}>
              {t('common.save')}
            </Button>
          </form>
        )}

        <ul className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="workspace-members-list">
          {members.map((m) => (
            <li key={m.userId} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {m.name}
                  {m.userId === currentUserId && (
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {t('workspaces.youBadge')}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{m.email}</div>
              </div>

              <div className="flex items-center gap-2">
                {isOwner ? (
                  <>
                    <select
                      aria-label={`${m.name} ${t('workspaces.roleLabel')}`}
                      data-testid={`member-role-${m.email}`}
                      value={m.role}
                      onChange={(e) => handleRoleChange(m.userId, e.target.value as WorkspaceRole)}
                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="owner">{t('overview.workspaceRole.owner')}</option>
                      <option value="editor">{t('overview.workspaceRole.editor')}</option>
                      <option value="viewer">{t('overview.workspaceRole.viewer')}</option>
                    </select>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveMember(m.userId)}
                    >
                      {t('workspaces.removeMember')}
                    </Button>
                  </>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {t(`overview.workspaceRole.${m.role}`)}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>

        {isOwner && (
          <form
            onSubmit={handleAddMember}
            className="border-t border-slate-100 pt-4 space-y-2 dark:border-slate-800"
          >
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {t('workspaces.addMemberTitle')}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('workspaces.addMemberHint')}</p>
            <div className="flex flex-wrap gap-2">
              <input
                type="email"
                required
                placeholder={t('workspaces.emailPlaceholder')}
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                className="flex-1 min-w-[200px] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <select
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value as WorkspaceRole)}
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="editor">{t('overview.workspaceRole.editor')}</option>
                <option value="viewer">{t('overview.workspaceRole.viewer')}</option>
                <option value="owner">{t('overview.workspaceRole.owner')}</option>
              </select>
              <Button type="submit" disabled={busy}>
                {t('workspaces.addMemberButton')}
              </Button>
            </div>
          </form>
        )}
      </section>

      {/* Create new workspace */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
          {t('workspaces.createTitle')}
        </h2>
        <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {t('workspaces.nameLabel')}
            </span>
            <input
              type="text"
              required
              data-testid="new-workspace-name"
              placeholder={t('workspaces.namePlaceholder')}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {t('workspaces.typeLabel')}
            </span>
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value as WorkspaceType)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="personal">{t('overview.workspaceType.personal')}</option>
              <option value="shared">{t('overview.workspaceType.shared')}</option>
              <option value="kids">{t('overview.workspaceType.kids')}</option>
            </select>
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {t('workspaces.starterLabel')}
            </span>
            <select
              value={starterCategories}
              onChange={(e) => setStarterCategories(e.target.value as 'none' | 'starter')}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="none">{t('workspaces.starterNone')}</option>
              <option value="starter">{t('workspaces.starterDefault')}</option>
            </select>
          </label>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={busy}>
              {t('workspaces.createButton')}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
