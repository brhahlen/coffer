import { NextResponse, type NextRequest } from 'next/server';
import { getAuthMode } from '@/lib/auth/config';
import { isDevUserKey, provisionDevUser } from '@/lib/auth/provision';
import { createSessionToken, setSessionCookie } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (getAuthMode() !== 'dev') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as { userKey?: unknown } | null;
  if (!body || !isDevUserKey(body.userKey)) {
    return NextResponse.json({ error: 'Invalid userKey. Expected "ben" or "partner".' }, { status: 400 });
  }

  const user = await provisionDevUser(body.userKey);
  const token = await createSessionToken({
    userId: user.id,
    email: user.email,
    name: user.name,
  });

  const response = NextResponse.json({
    ok: true,
    user: { id: user.id, name: user.name, email: user.email, locale: user.locale },
  });
  setSessionCookie(response, token);
  return response;
}
