export type AuthMode = 'oidc' | 'dev';

const DEV_FALLBACK_SECRET = 'coffer-dev-only-session-secret-do-not-use-in-prod';

type EnvMap = Record<string, string | undefined>;

export function getAuthMode(env: EnvMap = process.env): AuthMode {
  const raw = env.AUTH_MODE?.trim().toLowerCase();
  if (!raw || raw === 'oidc') {
    return 'oidc';
  }
  if (raw === 'dev') {
    return 'dev';
  }
  throw new Error(`Invalid AUTH_MODE "${env.AUTH_MODE}". Expected "oidc" or "dev".`);
}

export function getAppUrl(env: EnvMap = process.env): string {
  const raw = env.APP_URL?.trim() || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function isSecureCookie(env: EnvMap = process.env): boolean {
  return getAppUrl(env).startsWith('https://');
}

export function getSessionSecret(env: EnvMap = process.env): Uint8Array {
  const raw = env.SESSION_SECRET?.trim();
  if (raw && raw.length >= 32) {
    return new TextEncoder().encode(raw);
  }
  if (getAuthMode(env) === 'dev' && !raw) {
    return new TextEncoder().encode(DEV_FALLBACK_SECRET);
  }
  throw new Error('SESSION_SECRET must be set and at least 32 characters long');
}

export interface OidcConfig {
  issuer: string;
  clientId: string;
  clientSecret: string;
  scopes: string;
}

export function getOidcConfig(env: EnvMap = process.env): OidcConfig {
  const issuer = env.OIDC_ISSUER?.trim();
  const clientId = env.OIDC_CLIENT_ID?.trim();
  const clientSecret = env.OIDC_CLIENT_SECRET?.trim();

  if (!issuer || !clientId || !clientSecret) {
    throw new Error(
      'OIDC_ISSUER, OIDC_CLIENT_ID, and OIDC_CLIENT_SECRET are required when AUTH_MODE=oidc',
    );
  }

  return {
    issuer,
    clientId,
    clientSecret,
    scopes: env.OIDC_SCOPES?.trim() || 'openid profile email',
  };
}
