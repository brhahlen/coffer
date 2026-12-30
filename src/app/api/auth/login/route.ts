import { NextResponse } from 'next/server';
import { getAppUrl, getAuthMode, isSecureCookie } from '@/lib/auth/config';
import { createOidcAuthRequest, OIDC_STATE_COOKIE_NAME } from '@/lib/auth/oidc';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (getAuthMode() === 'dev') {
    return NextResponse.redirect(`${getAppUrl()}/login`);
  }

  try {
    const { authorizationUrl, stateToken } = await createOidcAuthRequest();
    const response = NextResponse.redirect(authorizationUrl);
    response.cookies.set(OIDC_STATE_COOKIE_NAME, stateToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecureCookie(),
      path: '/',
      maxAge: 600,
    });
    return response;
  } catch (error) {
    console.error('[auth/login] Failed to start OIDC flow:', error);
    return NextResponse.redirect(`${getAppUrl()}/login?error=oidc_init`);
  }
}
