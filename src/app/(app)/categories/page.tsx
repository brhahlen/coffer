import { asc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { CategoriesManager } from '@/components/categories-manager';
import { getDb } from '@/db';
import { categories, payees, tags } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth/current-user';
import { hasWorkspaceRole } from '@/lib/auth/workspace';
import type { SupportedLocale } from '@/lib/money';

export const dynamic = 'force-dynamic';

export default async function CategoriesPage() {
  const ctx = await getCurrentUser();
  if (!ctx || !ctx.activeWorkspace) {
    redirect('/login');
  }

  const locale = (await getLocale()) as SupportedLocale;
  const db = getDb();
  const wsId = ctx.activeWorkspace.id;

  const [catRows, payeeRows, tagRows] = await Promise.all([
    db
      .select()
      .from(categories)
      .where(eq(categories.workspaceId, wsId))
      .orderBy(asc(categories.kind), asc(categories.sortOrder), asc(categories.name)),
    db.select().from(payees).where(eq(payees.workspaceId, wsId)).orderBy(asc(payees.name)),
    db.select().from(tags).where(eq(tags.workspaceId, wsId)).orderBy(asc(tags.name)),
  ]);

  return (
    <CategoriesManager
      key={wsId}
      categories={catRows.map((c) => ({
        id: c.id,
        parentId: c.parentId,
        name: c.name,
        presetKey: c.presetKey,
        kind: c.kind,
        isArchived: c.isArchived,
      }))}
      payees={payeeRows.map((p) => ({
        id: p.id,
        name: p.name,
        defaultCategoryId: p.defaultCategoryId,
      }))}
      tags={tagRows.map((tg) => ({
        id: tg.id,
        name: tg.name,
      }))}
      locale={locale}
      canEdit={hasWorkspaceRole(ctx.activeWorkspace.role, 'editor')}
    />
  );
}
