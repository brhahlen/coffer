'use client';

import { Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { CategoryKind } from '@/db/schema';
import { getCategoryDisplayName } from '@/lib/ledger/presets';
import type { SupportedLocale } from '@/lib/money';

interface CategoryItem {
  id: string;
  parentId: string | null;
  name: string;
  presetKey: string | null;
  kind: CategoryKind;
  isArchived: boolean;
}

interface PayeeItem {
  id: string;
  name: string;
  defaultCategoryId: string | null;
}

interface TagItem {
  id: string;
  name: string;
}

interface CategoriesManagerProps {
  categories: CategoryItem[];
  payees: PayeeItem[];
  tags: TagItem[];
  locale: SupportedLocale;
  canEdit: boolean;
}

export function CategoriesManager({
  categories,
  payees,
  tags,
  locale,
  canEdit,
}: CategoriesManagerProps) {
  const router = useRouter();
  const t = useTranslations();

  const [tab, setTab] = useState<'categories' | 'payees' | 'tags'>('categories');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [dismissedPrompt, setDismissedPrompt] = useState(false);
  const [catName, setCatName] = useState('');
  const [catKind, setCatKind] = useState<CategoryKind>('expense');
  const [catParentId, setCatParentId] = useState('');
  const [payeeName, setPayeeName] = useState('');
  const [payeeCatId, setPayeeCatId] = useState('');
  const [tagName, setTagName] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!addModalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setAddModalOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addModalOpen]);

  const addButtonLabel =
    tab === 'categories'
      ? t('categories.addTitle')
      : tab === 'payees'
        ? t('payees.addTitle')
        : t('tags.addTitle');

  const activeCategories = categories.filter((c) => !c.isArchived);
  const parentOptions = activeCategories.filter((c) => c.parentId === null && c.kind === catKind);

  async function loadStarterPresets() {
    setError(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      const res = await fetch('/api/categories/presets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locale }),
      });
      const data = (await res.json().catch(() => null)) as {
        inserted?: number;
        error?: string;
      } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      setStatusMessage(t('categories.presetsLoaded', { count: data?.inserted ?? 0 }));
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      const res = await fetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: catName,
          kind: catKind,
          parentId: catParentId || null,
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      setCatName('');
      setAddModalOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteCategory(cat: CategoryItem) {
    const displayName = getCategoryDisplayName(cat, locale);
    if (!window.confirm(t('categories.deleteConfirm', { name: displayName }))) return;
    setError(null);
    const res = await fetch(`/api/categories/${cat.id}`, { method: 'DELETE' });
    if (res.ok) {
      router.refresh();
    }
  }

  async function handleCreatePayee(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/payees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: payeeName,
          defaultCategoryId: payeeCatId || null,
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      setPayeeName('');
      setPayeeCatId('');
      setAddModalOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handlePayeeCategoryChange(payeeId: string, defaultCategoryId: string) {
    setError(null);
    const res = await fetch(`/api/payees/${payeeId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ defaultCategoryId: defaultCategoryId || null }),
    });
    if (res.ok) {
      router.refresh();
    }
  }

  async function handleDeletePayee(payee: PayeeItem) {
    if (!window.confirm(t('payees.deleteConfirm', { name: payee.name }))) return;
    const res = await fetch(`/api/payees/${payee.id}`, { method: 'DELETE' });
    if (res.ok) {
      router.refresh();
    }
  }

  async function handleCreateTag(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: tagName }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? t('common.errorGeneric'));
        return;
      }
      setTagName('');
      setAddModalOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteTag(tag: TagItem) {
    if (!window.confirm(t('tags.deleteConfirm', { name: tag.name }))) return;
    const res = await fetch(`/api/tags/${tag.id}`, { method: 'DELETE' });
    if (res.ok) {
      router.refresh();
    }
  }

  function renderCategoryTree(kind: CategoryKind) {
    const ofKind = activeCategories.filter((c) => c.kind === kind);
    const roots = ofKind.filter((c) => c.parentId === null);
    const byParent = new Map<string, CategoryItem[]>();
    for (const c of ofKind) {
      if (c.parentId) {
        const list = byParent.get(c.parentId) ?? [];
        list.push(c);
        byParent.set(c.parentId, list);
      }
    }

    if (roots.length === 0) {
      return <p className="text-sm text-slate-500 dark:text-slate-400">{t('categories.emptyKind')}</p>;
    }

    return (
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {roots.map((root) => {
          const children = byParent.get(root.id) ?? [];
          return (
            <li key={root.id} className="py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {getCategoryDisplayName(root, locale)}
                  </span>
                  {root.presetKey && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      {t('categories.autoTranslatedBadge')}
                    </span>
                  )}
                </div>
                {canEdit && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDeleteCategory(root)}
                  >
                    {t('common.delete')}
                  </Button>
                )}
              </div>
              {children.length > 0 && (
                <ul className="mt-1.5 space-y-1 border-l-2 border-slate-100 pl-3 dark:border-slate-800">
                  {children.map((child) => (
                    <li
                      key={child.id}
                      className="flex items-center justify-between gap-2 text-sm text-slate-700 dark:text-slate-300"
                    >
                      <span>{getCategoryDisplayName(child, locale)}</span>
                      {canEdit && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteCategory(child)}
                        >
                          {t('common.delete')}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t('categories.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t('categories.subtitle')}
          </p>
        </div>

        {canEdit && (
          <Button
            type="button"
            data-testid="open-add-item-modal"
            onClick={() => {
              setError(null);
              setAddModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{addButtonLabel}</span>
          </Button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
        {(
          [
            { key: 'categories', label: `${t('categories.tabCategories')} (${activeCategories.length})` },
            { key: 'payees', label: `${t('categories.tabPayees')} (${payees.length})` },
            { key: 'tags', label: `${t('categories.tabTags')} (${tags.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            data-testid={`${item.key}-tab`}
            onClick={() => {
              setTab(item.key);
              setAddModalOpen(false);
            }}
            className={`border-b-2 px-3 py-2 text-sm font-medium cursor-pointer ${
              tab === item.key
                ? 'border-emerald-700 text-emerald-800 dark:border-emerald-400 dark:text-emerald-300'
                : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {!canEdit && (
        <div className="rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300">
          {t('common.readOnlyHint')}
        </div>
      )}

      {error && !addModalOpen && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
          {error}
        </div>
      )}

      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          {statusMessage}
        </div>
      )}

      {canEdit && addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={addButtonLabel}
            data-testid="add-item-modal"
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {addButtonLabel}
              </h2>
              <button
                type="button"
                aria-label={t('common.cancel')}
                onClick={() => setAddModalOpen(false)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {error && (
              <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
                {error}
              </div>
            )}

            {tab === 'categories' && (
              <form onSubmit={handleCreateCategory} className="space-y-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('categories.nameLabel')}
                  </span>
                  <input
                    type="text"
                    required
                    autoFocus
                    data-testid="category-name-input"
                    placeholder={t('categories.namePlaceholder')}
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('categories.kindLabel')}
                    </span>
                    <select
                      value={catKind}
                      onChange={(e) => {
                        setCatKind(e.target.value as CategoryKind);
                        setCatParentId('');
                      }}
                      className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="expense">{t('categories.kind.expense')}</option>
                      <option value="income">{t('categories.kind.income')}</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('categories.parentLabel')}
                    </span>
                    <select
                      value={catParentId}
                      onChange={(e) => setCatParentId(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="">{t('categories.noParent')}</option>
                      {parentOptions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {getCategoryDisplayName(p, locale)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="mt-2 flex items-center justify-end gap-2">
                  <Button type="button" variant="ghost" onClick={() => setAddModalOpen(false)}>
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" disabled={busy} data-testid="add-category-button">
                    {t('common.add')}
                  </Button>
                </div>
              </form>
            )}

            {tab === 'payees' && (
              <form onSubmit={handleCreatePayee} className="space-y-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('payees.nameLabel')}
                  </span>
                  <input
                    type="text"
                    required
                    autoFocus
                    data-testid="payee-name-input"
                    placeholder={t('payees.namePlaceholder')}
                    value={payeeName}
                    onChange={(e) => setPayeeName(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('payees.defaultCategoryLabel')}
                  </span>
                  <select
                    value={payeeCatId}
                    onChange={(e) => setPayeeCatId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="">{t('payees.noneCategory')}</option>
                    {activeCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {getCategoryDisplayName(c, locale)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="mt-2 flex items-center justify-end gap-2">
                  <Button type="button" variant="ghost" onClick={() => setAddModalOpen(false)}>
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" disabled={busy} data-testid="add-payee-button">
                    {t('common.add')}
                  </Button>
                </div>
              </form>
            )}

            {tab === 'tags' && (
              <form onSubmit={handleCreateTag} className="space-y-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('tags.nameLabel')}
                  </span>
                  <input
                    type="text"
                    required
                    autoFocus
                    data-testid="tag-name-input"
                    placeholder={t('tags.namePlaceholder')}
                    value={tagName}
                    onChange={(e) => setTagName(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
                <div className="mt-2 flex items-center justify-end gap-2">
                  <Button type="button" variant="ghost" onClick={() => setAddModalOpen(false)}>
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" disabled={busy} data-testid="add-tag-button">
                    {t('common.add')}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {tab === 'categories' && (
        <div className="space-y-6">
          {/* Opt-in starter categories prompt when empty */}
          {canEdit && activeCategories.length === 0 && !dismissedPrompt && (
            <section
              className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5 dark:border-emerald-900 dark:bg-emerald-950/30"
              data-testid="starter-categories-prompt"
            >
              <h2 className="text-base font-semibold text-emerald-950 dark:text-emerald-200">
                {t('categories.emptyPromptTitle')}
              </h2>
              <p className="mt-1 text-sm text-emerald-900/80 dark:text-emerald-300/80">
                {t('categories.emptyPromptBody')}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={busy}
                  data-testid="load-starter-presets"
                  onClick={loadStarterPresets}
                >
                  {t('categories.loadStarterPresets')}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setDismissedPrompt(true);
                    setError(null);
                    setAddModalOpen(true);
                  }}
                >
                  {t('categories.startFromScratch')}
                </Button>
              </div>
            </section>
          )}

          <div className="grid gap-6 md:grid-cols-2" data-testid="categories-tree">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('categories.expenseHeading')}
              </h2>
              {renderCategoryTree('expense')}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('categories.incomeHeading')}
              </h2>
              {renderCategoryTree('income')}
            </section>
          </div>
        </div>
      )}

      {tab === 'payees' && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          {payees.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('payees.empty')}</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="payees-list">
              {payees.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                >
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {p.name}
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`${p.name} ${t('payees.defaultCategoryLabel')}`}
                      disabled={!canEdit}
                      value={p.defaultCategoryId ?? ''}
                      onChange={(e) => handlePayeeCategoryChange(p.id, e.target.value)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="">{t('payees.noneCategory')}</option>
                      {activeCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {getCategoryDisplayName(c, locale)}
                        </option>
                      ))}
                    </select>
                    {canEdit && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeletePayee(p)}
                      >
                        {t('common.delete')}
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === 'tags' && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          {tags.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('tags.empty')}</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="tags-list">
              {tags.map((tg) => (
                <li key={tg.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    #{tg.name}
                  </span>
                  {canEdit && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeleteTag(tg)}
                    >
                      {t('common.delete')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
