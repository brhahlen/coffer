import { describe, expect, it } from 'vitest';
import { getAppUrl, getAuthMode, getOidcConfig, getSessionSecret, isSecureCookie } from './config';

describe('auth configuration', () => {
  it('fails closed to oidc when AUTH_MODE is unset and rejects invalid values', () => {
    expect(getAuthMode({})).toBe('oidc');
    expect(getAuthMode({ AUTH_MODE: 'oidc' })).toBe('oidc');
    expect(getAuthMode({ AUTH_MODE: 'dev' })).toBe('dev');
    expect(() => getAuthMode({ AUTH_MODE: 'invalid' })).toThrow();
  });

  it('enforces a >= 32-char SESSION_SECRET in oidc mode while allowing dev fallback', () => {
    expect(() => getSessionSecret({ AUTH_MODE: 'oidc' })).toThrow();
    expect(() => getSessionSecret({ AUTH_MODE: 'oidc', SESSION_SECRET: 'short' })).toThrow();
    expect(getSessionSecret({ AUTH_MODE: 'dev' }).byteLength).toBeGreaterThanOrEqual(32);
    expect(
      getSessionSecret({
        AUTH_MODE: 'oidc',
        SESSION_SECRET: 'a-valid-32-character-production-secret-value',
      }).byteLength,
    ).toBeGreaterThanOrEqual(32);
  });

  it('validates required OIDC settings', () => {
    expect(() => getOidcConfig({})).toThrow();
    expect(
      getOidcConfig({
        OIDC_ISSUER: 'https://auth.example.com/application/o/coffer/',
        OIDC_CLIENT_ID: 'client-id',
        OIDC_CLIENT_SECRET: 'client-secret',
      }),
    ).toMatchObject({
      issuer: 'https://auth.example.com/application/o/coffer/',
      clientId: 'client-id',
      clientSecret: 'client-secret',
      scopes: 'openid profile email',
    });
  });

  it('derives cookie security from APP_URL scheme and strips trailing slashes', () => {
    expect(getAppUrl({ APP_URL: 'https://coffer.example.com/' })).toBe('https://coffer.example.com');
    expect(isSecureCookie({ APP_URL: 'https://coffer.example.com' })).toBe(true);
    expect(isSecureCookie({ APP_URL: 'http://localhost:3000' })).toBe(false);
  });
});
