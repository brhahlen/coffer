'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { CategoryKind } from '@/db/schema';

interface CategoryItem {
  id: string;
  parentId: string | null;
  name: string;
  kind: CategoryKind;
  isArchived: boolean;
}

interface PayeeItem {
  id: string;
  name: string;
  defaultCategoryId: string | null;
}

interface CategoriesManagerProps {
  categories: CategoryItem[];
  payees: PayeeItem[];
  canEdit: boolean;
}

export function CategoriesManager({ categories, payees, canEdit }: CategoriesManagerProps) {
  const router = useRouter();
  const t = useTranslations();

  const [tab, setTab] = useState<'categories' | 'payees'>('categories');
  const [dismissedPrompt, setDismissedPrompt] = useState(false);
  const [catName, setCatName] = useState('');
  const [catKind, setCatKind] = useState<CategoryKind>('expense');
  const [catParentId, setCatParentId] = useState('');
  const [payeeName, setPayeeName] = useState('');
  const [payeeCatId, setPayeeCatId] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const catInputRef = useRef<HTMLInputElement>(null);

  const activeCategories = categories.filter((c) => !c.isArchived);
  const parentOptions = activeCategories.filter((c) => c.parentId === null && c.kind === catKind);

  async function loadPresets(locale: 'nl' | 'en') {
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
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteCategory(cat: CategoryItem) {
    if (!window.confirm(t('categories.deleteConfirm', { name: cat.name }))) return;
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
      return <p className="text-sm text-slate-500">{t('categories.emptyKind')}</p>;
    }

    return (
      <ul className="divide-y divide-slate-100">
        {roots.map((root) => {
          const children = byParent.get(root.id) ?? [];
          return (
            <li key={root.id} className="py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">{root.name}</span>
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
                <ul className="mt-1.5 space-y-1 border-l-2 border-slate-100 pl-3">
                  {children.map((child) => (
                    <li
                      key={child.id}
                      className="flex items-center justify-between gap-2 text-sm text-slate-700"
                    >
                      <span>{child.name}</span>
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
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          {t('categories.title')}
        </h1>
        <p className="mt-1 text-sm text-slate-600">{t('categories.subtitle')}</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab('categories')}
          className={`border-b-2 px-3 py-2 text-sm font-medium ${
            tab === 'categories'
              ? 'border-emerald-700 text-emerald-800'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          {t('categories.tabCategories')} ({activeCategories.length})
        </button>
        <button
          type="button"
          data-testid="payees-tab"
          onClick={() => setTab('payees')}
          className={`border-b-2 px-3 py-2 text-sm font-medium ${
            tab === 'payees'
              ? 'border-emerald-700 text-emerald-800'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          {t('categories.tabPayees')} ({payees.length})
        </button>
      </div>

      {!canEdit && (
        <div className="rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs text-slate-700">
          {t('common.readOnlyHint')}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900">
          {statusMessage}
        </div>
      )}

      {tab === 'categories' ? (
        <div className="space-y-6">
          {/* Opt-in starter categories prompt when empty */}
          {canEdit && activeCategories.length === 0 && !dismissedPrompt && (
            <section
              className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5"
              data-testid="starter-categories-prompt"
            >
              <h2 className="text-base font-semibold text-emerald-950">
                {t('categories.emptyPromptTitle')}
              </h2>
              <p className="mt-1 text-sm text-emerald-900/80">{t('categories.emptyPromptBody')}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={busy}
                  data-testid="load-nl-presets"
                  onClick={() => loadPresets('nl')}
                >
                  {t('categories.loadNlPresets')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  data-testid="load-en-presets"
                  onClick={() => loadPresets('en')}
                >
                  {t('categories.loadEnPresets')}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setDismissedPrompt(true);
                    setTimeout(() => catInputRef.current?.focus(), 0);
                  }}
                >
                  {t('categories.startFromScratch')}
                </Button>
              </div>
            </section>
          )}

          {canEdit && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                {t('categories.addTitle')}
              </h2>
              <form onSubmit={handleCreateCategory} className="grid gap-3 sm:grid-cols-4">
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-slate-700">
                    {t('categories.nameLabel')}
                  </span>
                  <input
                    ref={catInputRef}
                    type="text"
                    required
                    data-testid="category-name-input"
                    placeholder={t('categories.namePlaceholder')}
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    {t('categories.kindLabel')}
                  </span>
                  <select
                    value={catKind}
                    onChange={(e) => {
                      setCatKind(e.target.value as CategoryKind);
                      setCatParentId('');
                    }}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="expense">{t('categories.kind.expense')}</option>
                    <option value="income">{t('categories.kind.income')}</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    {t('categories.parentLabel')}
                  </span>
                  <select
                    value={catParentId}
                    onChange={(e) => setCatParentId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">{t('categories.noParent')}</option>
                    {parentOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="sm:col-span-4">
                  <Button type="submit" disabled={busy} data-testid="add-category-button">
                    {t('common.add')}
                  </Button>
                </div>
              </form>
            </section>
          )}

          <div className="grid gap-6 md:grid-cols-2" data-testid="categories-tree">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                {t('categories.expenseHeading')}
              </h2>
              {renderCategoryTree('expense')}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                {t('categories.incomeHeading')}
              </h2>
              {renderCategoryTree('income')}
            </section>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {canEdit && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">{t('payees.addTitle')}</h2>
              <form onSubmit={handleCreatePayee} className="grid gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    {t('payees.nameLabel')}
                  </span>
                  <input
                    type="text"
                    required
                    placeholder={t('payees.namePlaceholder')}
                    value={payeeName}
                    onChange={(e) => setPayeeName(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    {t('payees.defaultCategoryLabel')}
                  </span>
                  <select
                    value={payeeCatId}
                    onChange={(e) => setPayeeCatId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">{t('payees.noneCategory')}</option>
                    {activeCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex items-end">
                  <Button type="submit" disabled={busy}>
                    {t('common.add')}
                  </Button>
                </div>
              </form>
            </section>
          )}

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            {payees.length === 0 ? (
              <p className="text-sm text-slate-500">{t('payees.empty')}</p>
            ) : (
              <ul className="divide-y divide-slate-100" data-testid="payees-list">
                {payees.map((p) => (
                  <li
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                  >
                    <span className="text-sm font-medium text-slate-900">{p.name}</span>
                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`${p.name} ${t('payees.defaultCategoryLabel')}`}
                        disabled={!canEdit}
                        value={p.defaultCategoryId ?? ''}
                        onChange={(e) => handlePayeeCategoryChange(p.id, e.target.value)}
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      >
                        <option value="">{t('payees.noneCategory')}</option>
                        {activeCategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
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
        </div>
      )}
    </div>
  );
}
