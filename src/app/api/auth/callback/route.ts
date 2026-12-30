import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { getAppUrl, getAuthMode, isSecureCookie } from '@/lib/auth/config';
import {
  exchangeOidcCallback,
  getOidcCallbackUrl,
  OIDC_STATE_COOKIE_NAME,
  readOidcFlowState,
} from '@/lib/auth/oidc';
import { provisionUser } from '@/lib/auth/provision';
import { createSessionToken, setSessionCookie } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (getAuthMode() !== 'oidc') {
    return NextResponse.json({ error: 'OIDC callback is disabled in dev mode' }, { status: 404 });
  }

  const cookieStore = await cookies();
  const rawState = cookieStore.get(OIDC_STATE_COOKIE_NAME)?.value;
  const flowState = rawState ? await readOidcFlowState(rawState) : null;

  if (!flowState) {
    return NextResponse.redirect(`${getAppUrl()}/login?error=invalid_state`);
  }

  try {
    // Reconstruct callback URL from APP_URL so reverse-proxy internal hosts never break validation.
    const callbackUrl = new URL(getOidcCallbackUrl());
    callbackUrl.search = request.nextUrl.search;

    const identity = await exchangeOidcCallback(callbackUrl, flowState);
    const user = await provisionUser(identity);
    const token = await createSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
    });

    const response = NextResponse.redirect(`${getAppUrl()}/`);
    setSessionCookie(response, token);
    response.cookies.set(OIDC_STATE_COOKIE_NAME, '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecureCookie(),
      path: '/',
      maxAge: 0,
    });
    return response;
  } catch (error) {
    console.error('[auth/callback] OIDC callback failed:', error);
    return NextResponse.redirect(`${getAppUrl()}/login?error=oidc_callback`);
  }
}
