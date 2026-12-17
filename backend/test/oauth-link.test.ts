import type { Profile } from 'passport';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveOAuthUser, verifiedEmail } from '../src/auth/oauth.js';
import { UsersRepo } from '../src/users/repo.js';
import { TEST_DB, testApp } from './helpers.js';

const gh = (id: string, emails: { value: string; verified?: boolean; primary?: boolean }[]) =>
  ({ provider: 'github', id, displayName: 'Ada Lovelace', username: 'ada', emails }) as unknown as Profile;

describe('verifiedEmail', () => {
  it('takes only verified GitHub addresses, primary first', () => {
    expect(verifiedEmail('github', gh('1', [{ value: 'a@x.io', verified: false, primary: true }]))).toBeUndefined();
    expect(
      verifiedEmail('github', gh('1', [{ value: 'b@x.io', verified: true }, { value: 'C@x.io', verified: true, primary: true }])),
    ).toBe('c@x.io');
  });
  it('trusts the 42 school address', () => {
    expect(verifiedEmail('42', { id: '9', emails: [{ value: 'me@student.42.fr' }] } as unknown as Profile)).toBe('me@student.42.fr');
  });
});

describe.skipIf(!TEST_DB)('signing in with a provider', () => {
  let t: Awaited<ReturnType<typeof testApp>>;
  let users: UsersRepo;
  beforeAll(async () => {
    t = await testApp();
    users = new UsersRepo(t.db);
  });
  afterAll(() => t.close());

  it('links to the account with the same verified email and clears its password', async () => {
    const owner = await users.create({ email: 'ada@x.io', username: 'adal', firstName: 'Ada', lastName: 'L', passwordHash: 'hash' });
    const user = await resolveOAuthUser(users, 'github', gh('77', [{ value: 'Ada@x.io', verified: true, primary: true }]));
    expect(user.id).toBe(owner.id);
    expect(user.password_hash).toBeNull();
    expect(user.session_version).toBeGreaterThan(owner.session_version);
    expect((await resolveOAuthUser(users, 'github', gh('77', [])))?.id).toBe(owner.id);
  });

  it('refuses an unverified email', async () => {
    await expect(resolveOAuthUser(users, 'github', gh('78', [{ value: 'new@x.io', verified: false }]))).rejects.toThrow('no_email');
  });

  it('creates an account for a new verified email', async () => {
    const user = await resolveOAuthUser(users, 'github', gh('79', [{ value: 'grace@x.io', verified: true, primary: true }]));
    expect(user.email).toBe('grace@x.io');
    expect(user.password_hash).toBeNull();
  });
});
