import { describe, expect, it, beforeEach } from 'vitest';
import { credentialsSchema, hashPassword, issueTokens, verifyPassword } from './auth.mjs';

beforeEach(() => { process.env.JWT_SECRET = 'test-secret-that-is-longer-than-thirty-two-characters'; });

describe('account security primitives', () => {
  it('requires a real email and a long password', () => {
    expect(() => credentialsSchema.parse({ email: 'bad', password: 'short', displayName: 'x' })).toThrow();
    expect(credentialsSchema.parse({ email: ' User@Example.com ', password: 'long-password-123', displayName: '小满' })).toMatchObject({ email: 'user@example.com' });
  });
  it('stores passwords as bcrypt hashes and verifies them', async () => {
    const hash = await hashPassword('a-long-private-password');
    expect(hash).not.toContain('a-long-private-password');
    expect(await verifyPassword('a-long-private-password', hash)).toBe(true);
    expect(await verifyPassword('wrong-password', hash)).toBe(false);
  });
  it('rotates a refresh token session and returns a short-lived access token', async () => {
    const queries = [];
    const pool = { query: async (text, values) => { queries.push({ text, values }); return { rows: [] }; } };
    const result = await issueTokens(pool, { id: 'account-1', email: 'user@example.com', display_name: '小满', is_admin: false });
    expect(result.accessToken).toBeTruthy();
    expect(result.refreshToken).toBeTruthy();
    expect(result.expiresIn).toBe(900);
    expect(queries[0].text).toContain('refresh_sessions');
  });
});
