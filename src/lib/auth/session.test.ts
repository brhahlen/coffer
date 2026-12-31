import { describe, expect, it } from 'vitest';
import { createSessionToken, verifySessionToken } from './session';

const SECRET = new TextEncoder().encode('unit-test-secret-key-at-least-32-characters-long');
const OTHER_SECRET = new TextEncoder().encode('different-secret-key-at-least-32-characters-long');

describe('session JWT tokens', () => {
  it('signs and verifies a valid session payload', async () => {
    const token = await createSessionToken(
      { userId: 'user-123', email: 'alex@coffer.local', name: 'Alex' },
      SECRET,
      60,
    );
    const verified = await verifySessionToken(token, SECRET);
    expect(verified).toEqual({
      userId: 'user-123',
      email: 'alex@coffer.local',
      name: 'Alex',
    });
  });

  it('rejects tokens signed with a different secret or tampered payloads', async () => {
    const token = await createSessionToken(
      { userId: 'user-123', email: 'alex@coffer.local', name: 'Alex' },
      SECRET,
      60,
    );
    expect(await verifySessionToken(token, OTHER_SECRET)).toBeNull();
    expect(await verifySessionToken(`${token}tampered`, SECRET)).toBeNull();
    expect(await verifySessionToken('not-a-jwt', SECRET)).toBeNull();
  });

  it('rejects expired tokens', async () => {
    const token = await createSessionToken(
      { userId: 'user-123', email: 'alex@coffer.local', name: 'Alex' },
      SECRET,
      -5,
    );
    expect(await verifySessionToken(token, SECRET)).toBeNull();
  });
});
