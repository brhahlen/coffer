import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { getDb } from '@/db';
import { users } from '@/db/schema';
import { isSupportedLocale, LOCALE_COOKIE_NAME } from '@/i18n/config';
import { isSecureCookie } from '@/lib/auth/config';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { locale?: unknown } | null;
  if (!body || !isSupportedLocale(body.locale)) {
    return NextResponse.json({ error: 'Invalid locale. Expected "nl" or "en".' }, { status: 400 });
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    const session = await verifySessionToken(token);
    if (session) {
      await getDb()
        .update(users)
        .set({ locale: body.locale, updatedAt: new Date() })
        .where(eq(users.id, session.userId))
        .catch((err) => {
          console.warn('[locale] Failed to persist user locale:', err);
        });
    }
  }

  const response = NextResponse.json({ ok: true, locale: body.locale });
  response.cookies.set(LOCALE_COOKIE_NAME, body.locale, {
    httpOnly: false,
    sameSite: 'lax',
    secure: isSecureCookie(),
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
