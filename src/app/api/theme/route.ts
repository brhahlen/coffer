import { NextResponse, type NextRequest } from 'next/server';
import { isSecureCookie } from '@/lib/auth/config';
import { isThemeMode, THEME_COOKIE_NAME } from '@/lib/theme';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { theme?: unknown } | null;
  if (!body || !isThemeMode(body.theme)) {
    return NextResponse.json(
      { error: 'Invalid theme. Expected "system", "light", or "dark".' },
      { status: 400 },
    );
  }

  const response = NextResponse.json({ ok: true, theme: body.theme });
  response.cookies.set(THEME_COOKIE_NAME, body.theme, {
    httpOnly: false,
    sameSite: 'lax',
    secure: isSecureCookie(),
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
