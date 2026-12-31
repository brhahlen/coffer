import { eq } from 'drizzle-orm';
import type { PgTransaction } from 'drizzle-orm/pg-core';
import { categories, type CategoryKind } from '@/db/schema';
import type { SupportedLocale } from '@/lib/money';

export interface CategoryPresetLeaf {
  key: string;
  names: Record<SupportedLocale, string>;
}

export interface CategoryPresetGroup extends CategoryPresetLeaf {
  kind: CategoryKind;
  children?: CategoryPresetLeaf[];
}

export const STARTER_CATEGORIES: CategoryPresetGroup[] = [
  { key: 'income_salary', kind: 'income', names: { nl: 'Salaris', en: 'Salary' } },
  { key: 'income_other', kind: 'income', names: { nl: 'Overige inkomsten', en: 'Other Income' } },
  {
    key: 'expense_housing',
    kind: 'expense',
    names: { nl: 'Wonen', en: 'Housing' },
    children: [
      { key: 'expense_housing_rent', names: { nl: 'Huur / Hypotheek', en: 'Rent / Mortgage' } },
      { key: 'expense_housing_utilities', names: { nl: 'Energie & Water', en: 'Utilities' } },
      { key: 'expense_housing_internet', names: { nl: 'Internet & TV', en: 'Internet & TV' } },
    ],
  },
  {
    key: 'expense_food',
    kind: 'expense',
    names: { nl: 'Boodschappen & Eten', en: 'Food & Dining' },
    children: [
      { key: 'expense_food_groceries', names: { nl: 'Boodschappen', en: 'Groceries' } },
      { key: 'expense_food_dining', names: { nl: 'Uit eten', en: 'Dining Out' } },
    ],
  },
  {
    key: 'expense_transport',
    kind: 'expense',
    names: { nl: 'Vervoer', en: 'Transport' },
    children: [
      { key: 'expense_transport_fuel', names: { nl: 'Brandstof & OV', en: 'Fuel & Transit' } },
      { key: 'expense_transport_car', names: { nl: 'Auto & Verzekering', en: 'Car & Insurance' } },
    ],
  },
  {
    key: 'expense_subscriptions',
    kind: 'expense',
    names: { nl: 'Abonnementen', en: 'Subscriptions' },
    children: [
      {
        key: 'expense_subscriptions_streaming',
        names: { nl: 'Streaming & Software', en: 'Streaming & Software' },
      },
      { key: 'expense_subscriptions_telecom', names: { nl: 'Telecom', en: 'Phone & Mobile' } },
    ],
  },
  {
    key: 'expense_personal',
    kind: 'expense',
    names: { nl: 'Persoonlijk', en: 'Personal' },
    children: [
      { key: 'expense_personal_health', names: { nl: 'Zorg & Gezondheid', en: 'Health & Medical' } },
      { key: 'expense_personal_shopping', names: { nl: 'Winkelen', en: 'Shopping' } },
      { key: 'expense_personal_leisure', names: { nl: 'Vrije tijd', en: 'Leisure' } },
    ],
  },
  {
    key: 'expense_savings_other',
    kind: 'expense',
    names: { nl: 'Sparen & Overig', en: 'Savings & Other' },
    children: [
      { key: 'expense_savings_other_savings', names: { nl: 'Sparen', en: 'Savings' } },
      { key: 'expense_savings_other_misc', names: { nl: 'Overig', en: 'Miscellaneous' } },
    ],
  },
];

const PRESET_BY_KEY = new Map<string, Record<SupportedLocale, string>>();
for (const group of STARTER_CATEGORIES) {
  PRESET_BY_KEY.set(group.key, group.names);
  for (const child of group.children ?? []) {
    PRESET_BY_KEY.set(child.key, child.names);
  }
}

/**
 * Resolves a category's localized display name: starter categories with a presetKey
 * translate automatically when toggling NL/EN; custom or renamed categories use their stored name.
 */
export function getCategoryDisplayName(
  category: { name: string; presetKey?: string | null },
  locale: SupportedLocale,
): string {
  if (category.presetKey) {
    const localized = PRESET_BY_KEY.get(category.presetKey)?.[locale];
    if (localized) return localized;
  }
  return category.name;
}

/**
 * Idempotently inserts starter categories with presetKey set, and backfills presetKey on
 * any matching Phase 1 starter rows that were created before presetKey existed.
 */
export async function seedStarterCategories(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dbOrTx: PgTransaction<any, any, any> | { select: any; insert: any; update: any },
  workspaceId: string,
  locale: SupportedLocale = 'nl',
): Promise<number> {
  const existing = (await dbOrTx
    .select({
      id: categories.id,
      name: categories.name,
      presetKey: categories.presetKey,
      kind: categories.kind,
      parentId: categories.parentId,
    })
    .from(categories)
    .where(eq(categories.workspaceId, workspaceId))) as Array<{
    id: string;
    name: string;
    presetKey: string | null;
    kind: CategoryKind;
    parentId: string | null;
  }>;

  const byPresetKey = new Map<string, string>();
  const existingParentsByName = new Map<string, { id: string; presetKey: string | null }>();
  const existingChildrenByName = new Map<string, { id: string; presetKey: string | null }>();

  for (const row of existing) {
    if (row.presetKey) {
      byPresetKey.set(row.presetKey, row.id);
    }
    const lower = row.name.trim().toLowerCase();
    if (row.parentId === null) {
      existingParentsByName.set(`${row.kind}:${lower}`, { id: row.id, presetKey: row.presetKey });
    } else {
      existingChildrenByName.set(`${row.parentId}:${lower}`, {
        id: row.id,
        presetKey: row.presetKey,
      });
    }
  }

  let inserted = 0;

  for (let i = 0; i < STARTER_CATEGORIES.length; i += 1) {
    const group = STARTER_CATEGORIES[i];
    let parentId = byPresetKey.get(group.key);

    if (!parentId) {
      const matched =
        existingParentsByName.get(`${group.kind}:${group.names.nl.toLowerCase()}`) ??
        existingParentsByName.get(`${group.kind}:${group.names.en.toLowerCase()}`);
      if (matched) {
        parentId = matched.id;
        if (!matched.presetKey) {
          await dbOrTx
            .update(categories)
            .set({ presetKey: group.key, updatedAt: new Date() })
            .where(eq(categories.id, matched.id));
        }
      }
    }

    if (!parentId) {
      const [created] = (await dbOrTx
        .insert(categories)
        .values({
          workspaceId,
          parentId: null,
          name: group.names[locale],
          presetKey: group.key,
          kind: group.kind,
          sortOrder: i * 10,
        })
        .returning({ id: categories.id })) as Array<{ id: string }>;
      parentId = created.id;
      inserted += 1;
    }

    byPresetKey.set(group.key, parentId);

    for (let j = 0; j < (group.children?.length ?? 0); j += 1) {
      const child = group.children![j];
      let childId = byPresetKey.get(child.key);

      if (!childId) {
        const matched =
          existingChildrenByName.get(`${parentId}:${child.names.nl.toLowerCase()}`) ??
          existingChildrenByName.get(`${parentId}:${child.names.en.toLowerCase()}`);
        if (matched) {
          childId = matched.id;
          if (!matched.presetKey) {
            await dbOrTx
              .update(categories)
              .set({ presetKey: child.key, updatedAt: new Date() })
              .where(eq(categories.id, matched.id));
          }
        }
      }

      if (!childId) {
        const [createdChild] = (await dbOrTx
          .insert(categories)
          .values({
            workspaceId,
            parentId,
            name: child.names[locale],
            presetKey: child.key,
            kind: group.kind,
            sortOrder: j * 10,
          })
          .returning({ id: categories.id })) as Array<{ id: string }>;
        childId = createdChild.id;
        inserted += 1;
      }

      byPresetKey.set(child.key, childId);
    }
  }

  return inserted;
}
