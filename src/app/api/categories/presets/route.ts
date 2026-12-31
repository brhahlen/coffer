import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { isSupportedLocale } from '@/i18n/config';
import { requireWorkspaceContext } from '@/lib/auth/workspace';
import { seedStarterCategories } from '@/lib/ledger/presets';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await requireWorkspaceContext({ minRole: 'editor' });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as { locale?: unknown } | null;
  const locale =
    body && isSupportedLocale(body.locale) ? body.locale : auth.ctx.user.locale;

  const inserted = await getDb().transaction((tx) =>
    seedStarterCategories(tx, auth.workspace.id, locale),
  );

  return NextResponse.json({ ok: true, inserted }, { status: 201 });
}
