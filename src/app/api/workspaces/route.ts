import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { workspaceMembers, workspaces } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth/current-user';
import { setActiveWorkspaceCookie } from '@/lib/auth/workspace';
import { seedStarterCategories } from '@/lib/ledger/presets';
import { isWorkspaceType, parseCurrency, parseRequiredName } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function GET() {
  const ctx = await getCurrentUser();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return NextResponse.json({
    workspaces: ctx.workspaces,
    activeWorkspaceId: ctx.activeWorkspace?.id ?? null,
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getCurrentUser();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const name = parseRequiredName(body.name, 80);
  if (!name) {
    return NextResponse.json({ error: 'Workspace name is required' }, { status: 400 });
  }

  const type = body.type === undefined ? 'personal' : body.type;
  if (!isWorkspaceType(type)) {
    return NextResponse.json({ error: 'Invalid workspace type' }, { status: 400 });
  }

  const currency = body.currency === undefined ? 'EUR' : parseCurrency(body.currency);
  if (!currency) {
    return NextResponse.json({ error: 'Invalid 3-letter ISO currency code' }, { status: 400 });
  }

  const starterCategories = body.starterCategories ?? 'none';
  if (
    starterCategories !== 'none' &&
    starterCategories !== 'starter' &&
    starterCategories !== 'nl' &&
    starterCategories !== 'en'
  ) {
    return NextResponse.json({ error: 'Invalid starterCategories option' }, { status: 400 });
  }

  const db = getDb();
  const created = await db.transaction(async (tx) => {
    const [workspace] = await tx
      .insert(workspaces)
      .values({ name, type, currency })
      .returning();

    await tx.insert(workspaceMembers).values({
      workspaceId: workspace.id,
      userId: ctx.user.id,
      role: 'owner',
    });

    if (starterCategories !== 'none') {
      const seedLocale =
        starterCategories === 'nl' || starterCategories === 'en'
          ? starterCategories
          : ctx.user.locale;
      await seedStarterCategories(tx, workspace.id, seedLocale);
    }

    return workspace;
  });

  const response = NextResponse.json({ workspace: { ...created, role: 'owner' } }, { status: 201 });
  setActiveWorkspaceCookie(response, created.id);
  return response;
}
