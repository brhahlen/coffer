import * as client from 'openid-client';
import { NextResponse } from 'next/server';
import { getAppUrl, getAuthMode } from '@/lib/auth/config';
import { discoverOidcConfiguration } from '@/lib/auth/oidc';
import { clearSessionCookie } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function POST() {
  let redirectTo = '/login';

  if (getAuthMode() === 'oidc') {
    try {
      const config = await discoverOidcConfiguration();
      if (config.serverMetadata().end_session_endpoint) {
        redirectTo = client
          .buildEndSessionUrl(config, { post_logout_redirect_uri: `${getAppUrl()}/login` })
          .toString();
      }
    } catch {
      // Fall back cleanly to local /login if discovery is unreachable during sign-out.
    }
  }

  const response = NextResponse.json({ ok: true, redirectTo });
  clearSessionCookie(response);
  return response;
}
