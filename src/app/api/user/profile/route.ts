import { eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { users } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

export async function PATCH(request: NextRequest) {
  const ctx = await getCurrentUser();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { preferredName?: unknown } | null;
  if (!body || (body.preferredName !== null && typeof body.preferredName !== 'string')) {
    return NextResponse.json({ error: 'Invalid preferredName' }, { status: 400 });
  }

  const trimmed = typeof body.preferredName === 'string' ? body.preferredName.trim() : '';
  if (trimmed.length > 80) {
    return NextResponse.json({ error: 'Display name must be 80 characters or fewer' }, { status: 400 });
  }

  const preferredName = trimmed.length > 0 ? trimmed : null;
  const [updated] = await getDb()
    .update(users)
    .set({ preferredName, updatedAt: new Date() })
    .where(eq(users.id, ctx.user.id))
    .returning();

  return NextResponse.json({
    ok: true,
    preferredName: updated.preferredName,
    displayName: updated.preferredName?.trim() || updated.name,
  });
}
