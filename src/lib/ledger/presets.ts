import { eq } from 'drizzle-orm';
import type { PgTransaction } from 'drizzle-orm/pg-core';
import { categories, type CategoryKind } from '@/db/schema';
import type { SupportedLocale } from '@/lib/money';

export interface CategoryPresetGroup {
  name: string;
  kind: CategoryKind;
  children?: string[];
}

export const STARTER_CATEGORY_PRESETS: Record<SupportedLocale, CategoryPresetGroup[]> = {
  nl: [
    { name: 'Salaris', kind: 'income' },
    { name: 'Overige inkomsten', kind: 'income' },
    {
      name: 'Wonen',
      kind: 'expense',
      children: ['Huur / Hypotheek', 'Energie & Water', 'Internet & TV'],
    },
    {
      name: 'Boodschappen & Eten',
      kind: 'expense',
      children: ['Boodschappen', 'Uit eten'],
    },
    {
      name: 'Vervoer',
      kind: 'expense',
      children: ['Brandstof & OV', 'Auto & Verzekering'],
    },
    {
      name: 'Abonnementen',
      kind: 'expense',
      children: ['Streaming & Software', 'Telecom'],
    },
    {
      name: 'Persoonlijk',
      kind: 'expense',
      children: ['Zorg & Gezondheid', 'Winkelen', 'Vrije tijd'],
    },
    {
      name: 'Sparen & Overig',
      kind: 'expense',
      children: ['Sparen', 'Overig'],
    },
  ],
  en: [
    { name: 'Salary', kind: 'income' },
    { name: 'Other Income', kind: 'income' },
    {
      name: 'Housing',
      kind: 'expense',
      children: ['Rent / Mortgage', 'Utilities', 'Internet & TV'],
    },
    {
      name: 'Food & Dining',
      kind: 'expense',
      children: ['Groceries', 'Dining Out'],
    },
    {
      name: 'Transport',
      kind: 'expense',
      children: ['Fuel & Transit', 'Car & Insurance'],
    },
    {
      name: 'Subscriptions',
      kind: 'expense',
      children: ['Streaming & Software', 'Phone & Mobile'],
    },
    {
      name: 'Personal',
      kind: 'expense',
      children: ['Health & Medical', 'Shopping', 'Leisure'],
    },
    {
      name: 'Savings & Other',
      kind: 'expense',
      children: ['Savings', 'Miscellaneous'],
    },
  ],
};

/**
 * Idempotently inserts starter category presets into a workspace when the user
 * explicitly opts in (either during workspace creation or from the empty-state prompt).
 */
export async function seedStarterCategories(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dbOrTx: PgTransaction<any, any, any> | { select: any; insert: any },
  workspaceId: string,
  locale: SupportedLocale,
): Promise<number> {
  const existing = (await dbOrTx
    .select({
      id: categories.id,
      name: categories.name,
      kind: categories.kind,
      parentId: categories.parentId,
    })
    .from(categories)
    .where(eq(categories.workspaceId, workspaceId))) as Array<{
    id: string;
    name: string;
    kind: CategoryKind;
    parentId: string | null;
  }>;

  const existingParents = new Map<string, string>();
  const existingChildren = new Set<string>();

  for (const row of existing) {
    const key = `${row.kind}:${row.name.trim().toLowerCase()}`;
    if (row.parentId === null) {
      existingParents.set(key, row.id);
    } else {
      existingChildren.add(`${row.parentId}:${row.name.trim().toLowerCase()}`);
    }
  }

  let inserted = 0;
  const presets = STARTER_CATEGORY_PRESETS[locale];

  for (let i = 0; i < presets.length; i += 1) {
    const group = presets[i];
    const parentKey = `${group.kind}:${group.name.toLowerCase()}`;
    let parentId = existingParents.get(parentKey);

    if (!parentId) {
      const [created] = (await dbOrTx
        .insert(categories)
        .values({
          workspaceId,
          parentId: null,
          name: group.name,
          kind: group.kind,
          sortOrder: i * 10,
        })
        .returning({ id: categories.id })) as Array<{ id: string }>;
      parentId = created.id;
      existingParents.set(parentKey, parentId);
      inserted += 1;
    }

    if (group.children) {
      for (let j = 0; j < group.children.length; j += 1) {
        const childName = group.children[j];
        const childKey = `${parentId}:${childName.toLowerCase()}`;
        if (existingChildren.has(childKey)) {
          continue;
        }
        await dbOrTx.insert(categories).values({
          workspaceId,
          parentId,
          name: childName,
          kind: group.kind,
          sortOrder: j * 10,
        });
        existingChildren.add(childKey);
        inserted += 1;
      }
    }
  }

  return inserted;
}
