import { asc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { CategoriesManager } from '@/components/categories-manager';
import { getDb } from '@/db';
import { categories, payees } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth/current-user';
import { hasWorkspaceRole } from '@/lib/auth/workspace';

export const dynamic = 'force-dynamic';

export default async function CategoriesPage() {
  const ctx = await getCurrentUser();
  if (!ctx || !ctx.activeWorkspace) {
    redirect('/login');
  }

  const db = getDb();
  const [catRows, payeeRows] = await Promise.all([
    db
      .select()
      .from(categories)
      .where(eq(categories.workspaceId, ctx.activeWorkspace.id))
      .orderBy(asc(categories.kind), asc(categories.sortOrder), asc(categories.name)),
    db
      .select()
      .from(payees)
      .where(eq(payees.workspaceId, ctx.activeWorkspace.id))
      .orderBy(asc(payees.name)),
  ]);

  return (
    <CategoriesManager
      key={ctx.activeWorkspace.id}
      categories={catRows.map((c) => ({
        id: c.id,
        parentId: c.parentId,
        name: c.name,
        kind: c.kind,
        isArchived: c.isArchived,
      }))}
      payees={payeeRows.map((p) => ({
        id: p.id,
        name: p.name,
        defaultCategoryId: p.defaultCategoryId,
      }))}
      canEdit={hasWorkspaceRole(ctx.activeWorkspace.role, 'editor')}
    />
  );
}
