import { eq } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { users } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth/current-user';
import { parseMinorUnitsInput } from '@/lib/ledger/validation';

export const dynamic = 'force-dynamic';

export async function PATCH(request: NextRequest) {
  const ctx = await getCurrentUser();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    preferredName?: unknown;
    lowBalanceThresholdCents?: unknown;
    lowBalanceThreshold?: unknown;
  } | null;

  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const updates: {
    preferredName?: string | null;
    lowBalanceThresholdCents?: number;
    updatedAt: Date;
  } = { updatedAt: new Date() };

  const hasPreferredName = 'preferredName' in body;
  const hasThreshold = 'lowBalanceThresholdCents' in body || 'lowBalanceThreshold' in body;

  if (!hasPreferredName && !hasThreshold) {
    return NextResponse.json({ error: 'No updatable profile fields provided' }, { status: 400 });
  }

  if (hasPreferredName) {
    if (body.preferredName !== null && typeof body.preferredName !== 'string') {
      return NextResponse.json({ error: 'Invalid preferredName' }, { status: 400 });
    }
    const trimmed = typeof body.preferredName === 'string' ? body.preferredName.trim() : '';
    if (trimmed.length > 80) {
      return NextResponse.json(
        { error: 'Display name must be 80 characters or fewer' },
        { status: 400 },
      );
    }
    updates.preferredName = trimmed.length > 0 ? trimmed : null;
  }

  if (hasThreshold) {
    const rawThreshold = body.lowBalanceThresholdCents ?? body.lowBalanceThreshold;
    const cents = parseMinorUnitsInput(rawThreshold);
    if (cents === null || cents < 0) {
      return NextResponse.json(
        { error: 'Low balance threshold must be a non-negative monetary amount' },
        { status: 400 },
      );
    }
    updates.lowBalanceThresholdCents = cents;
  }

  const [updated] = await getDb()
    .update(users)
    .set(updates)
    .where(eq(users.id, ctx.user.id))
    .returning();

  return NextResponse.json({
    ok: true,
    preferredName: updated.preferredName,
    displayName: updated.preferredName?.trim() || updated.name,
    lowBalanceThresholdCents: updated.lowBalanceThresholdCents,
  });
}
