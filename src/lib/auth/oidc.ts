import { jwtVerify, SignJWT } from 'jose';
import * as client from 'openid-client';
import { getAppUrl, getOidcConfig, getSessionSecret } from './config';

export const OIDC_STATE_COOKIE_NAME = 'coffer_oidc_state';

export interface OidcFlowState {
  state: string;
  nonce: string;
  codeVerifier: string;
}

let cachedConfig: { issuer: string; promise: Promise<client.Configuration> } | null = null;

export function discoverOidcConfiguration(): Promise<client.Configuration> {
  const cfg = getOidcConfig();
  if (!cachedConfig || cachedConfig.issuer !== cfg.issuer) {
    cachedConfig = {
      issuer: cfg.issuer,
      promise: client.discovery(new URL(cfg.issuer), cfg.clientId, cfg.clientSecret),
    };
  }
  return cachedConfig.promise;
}

export function getOidcCallbackUrl(): string {
  return `${getAppUrl()}/api/auth/callback`;
}

export async function createOidcAuthRequest(): Promise<{
  authorizationUrl: URL;
  stateToken: string;
}> {
  const config = await discoverOidcConfiguration();
  const oidcCfg = getOidcConfig();
  const codeVerifier = client.randomPKCECodeVerifier();
  const codeChallenge = await client.calculatePKCECodeChallenge(codeVerifier);
  const state = client.randomState();
  const nonce = client.randomNonce();

  const authorizationUrl = client.buildAuthorizationUrl(config, {
    redirect_uri: getOidcCallbackUrl(),
    scope: oidcCfg.scopes,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    state,
    nonce,
  });

  const stateToken = await new SignJWT({ state, nonce, codeVerifier })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(getSessionSecret());

  return { authorizationUrl, stateToken };
}

export async function readOidcFlowState(token: string): Promise<OidcFlowState | null> {
  try {
    const { payload } = await jwtVerify(token, getSessionSecret(), { algorithms: ['HS256'] });
    if (
      typeof payload.state !== 'string' ||
      typeof payload.nonce !== 'string' ||
      typeof payload.codeVerifier !== 'string'
    ) {
      return null;
    }
    return {
      state: payload.state,
      nonce: payload.nonce,
      codeVerifier: payload.codeVerifier,
    };
  } catch {
    return null;
  }
}

export async function exchangeOidcCallback(
  callbackUrl: URL,
  flowState: OidcFlowState,
): Promise<{ oidcSubject: string; email: string; name: string }> {
  const config = await discoverOidcConfiguration();
  const tokens = await client.authorizationCodeGrant(config, callbackUrl, {
    pkceCodeVerifier: flowState.codeVerifier,
    expectedState: flowState.state,
    expectedNonce: flowState.nonce,
  });

  const claims = tokens.claims();
  if (!claims?.sub) {
    throw new Error('OIDC ID token did not contain a subject (sub) claim');
  }

  let email = typeof claims.email === 'string' ? claims.email : undefined;
  let name =
    typeof claims.name === 'string'
      ? claims.name
      : typeof claims.preferred_username === 'string'
        ? claims.preferred_username
        : undefined;

  if ((!email || !name) && tokens.access_token) {
    try {
      const userInfo = await client.fetchUserInfo(config, tokens.access_token, claims.sub);
      email = email ?? (typeof userInfo.email === 'string' ? userInfo.email : undefined);
      name =
        name ??
        (typeof userInfo.name === 'string'
          ? userInfo.name
          : typeof userInfo.preferred_username === 'string'
            ? userInfo.preferred_username
            : undefined);
    } catch (err) {
      console.warn('[auth] OIDC userinfo fetch failed, falling back to ID token claims:', err);
    }
  }

  const resolvedEmail = email || `${claims.sub}@oidc.local`;
  const resolvedName = name || resolvedEmail.split('@')[0];

  return {
    oidcSubject: claims.sub,
    email: resolvedEmail,
    name: resolvedName,
  };
}
