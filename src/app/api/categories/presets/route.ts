import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { isSupportedLocale } from '@/i18n/config';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { seedStarterCategories } from '@/lib/ledger/presets';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as { locale?: unknown } | null;
  if (!body || !isSupportedLocale(body.locale)) {
    return NextResponse.json({ error: 'Expected locale "nl" or "en"' }, { status: 400 });
  }
  const locale = body.locale;

  const inserted = await getDb().transaction((tx) =>
    seedStarterCategories(tx, auth.workspace.id, locale),
  );

  return NextResponse.json({ ok: true, inserted }, { status: 201 });
}
