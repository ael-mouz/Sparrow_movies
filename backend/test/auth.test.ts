import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { browser, newUser, TEST_DB, testApp } from './helpers.js';

describe.skipIf(!TEST_DB)('accounts', () => {
  let t: Awaited<ReturnType<typeof testApp>>;
  beforeAll(async () => {
    t = await testApp();
  });
  afterAll(() => t.close());

  describe('register', () => {
    it('creates the account, logs in, and never stores the plain password', async () => {
      const b = browser(t.app);
      const u = newUser();
      const res = await b.post('/api/auth/register').send(u);
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ username: u.username, email: u.email, firstName: 'Ada', language: 'en' });
      expect(res.body).not.toHaveProperty('passwordHash');
      expect(res.headers['set-cookie']?.[0]).toMatch(/sid=.*HttpOnly/);

      const me = await b.get('/api/auth/me');
      expect(me.status).toBe(200);
      expect(me.body.id).toBe(res.body.id);

      const { rows } = await t.db.query('SELECT password_hash FROM users WHERE id = $1', [res.body.id]);
      expect(rows[0].password_hash).toMatch(/^\$argon2id\$/);
      expect(rows[0].password_hash).not.toContain(u.password);
    });

    it.each([
      ['email', { email: 'not-an-email' }],
      ['username', { username: 'a b<script>' }],
      ['first name', { firstName: '<img src=x>' }],
      ['short password', { password: 'abc1' }],
      ['password without digits', { password: 'onlyletters' }],
      ['common password', { password: 'password123' }],
    ])('rejects an invalid %s with 400', async (_label, override) => {
      const res = await browser(t.app).post('/api/auth/register').send(newUser(override));
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Invalid request');
    });

    it('rejects duplicate email and username with 409', async () => {
      const u = newUser();
      await browser(t.app).post('/api/auth/register').send(u);
      const sameEmail = await browser(t.app).post('/api/auth/register').send(newUser({ email: u.email.toUpperCase() }));
      expect(sameEmail.status).toBe(409);
      const sameName = await browser(t.app).post('/api/auth/register').send(newUser({ username: u.username }));
      expect(sameName.status).toBe(409);
    });

    it('treats SQL in fields as plain text', async () => {
      const res = await browser(t.app)
        .post('/api/auth/login')
        .send({ username: "' OR '1'='1", password: "' OR '1'='1" });
      expect(res.status).toBe(401);
    });
  });

  describe('login and logout', () => {
    it('logs in with username and password, and out in one call', async () => {
      const u = newUser();
      await browser(t.app).post('/api/auth/register').send(u);
      const b = browser(t.app);
      expect((await b.post('/api/auth/login').send({ username: u.username, password: 'wrongpass1' })).status).toBe(401);
      expect((await b.post('/api/auth/login').send({ username: u.username, password: u.password })).status).toBe(200);
      expect((await b.get('/api/auth/me')).status).toBe(200);
      expect((await b.post('/api/auth/logout')).status).toBe(204);
      expect((await b.get('/api/auth/me')).status).toBe(401);
    });

    it('ignores a forged session cookie', async () => {
      const res = await browser(t.app).get('/api/auth/me').set('Cookie', 'sid=eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.');
      expect(res.status).toBe(401);
    });
  });

  describe('password reset', () => {
    it('mails a one-time link that sets a new password and ends old sessions', async () => {
      const u = newUser();
      const old = browser(t.app);
      await old.post('/api/auth/register').send(u);

      const res = await browser(t.app).post('/api/auth/forgot-password').send({ email: u.email });
      expect(res.status).toBe(204);
      const mail = t.mailer.sent.at(-1)!;
      expect(mail.to).toBe(u.email);
      const token = /token=([A-Za-z0-9_-]{43})/.exec(mail.text)![1]!;

      const b = browser(t.app);
      const reset = await b.post('/api/auth/reset-password').send({ token, password: 'newpopcorn99' });
      expect(reset.status).toBe(200);
      expect((await b.get('/api/auth/me')).status).toBe(200);
      expect((await old.get('/api/auth/me')).status).toBe(401);

      const again = await browser(t.app).post('/api/auth/reset-password').send({ token, password: 'another12345' });
      expect(again.status).toBe(400);
      const login = await browser(t.app).post('/api/auth/login').send({ username: u.username, password: 'newpopcorn99' });
      expect(login.status).toBe(200);
    });

    it('answers the same for unknown emails and sends nothing', async () => {
      const before = t.mailer.sent.length;
      const res = await browser(t.app).post('/api/auth/forgot-password').send({ email: 'nobody@example.com' });
      expect(res.status).toBe(204);
      expect(t.mailer.sent.length).toBe(before);
    });
  });

  describe('profiles', () => {
    it('shows other profiles without their email, and the full profile to its owner', async () => {
      const a = browser(t.app);
      const b = browser(t.app);
      const ua = (await a.post('/api/auth/register').send(newUser())).body;
      await b.post('/api/auth/register').send(newUser());

      const seenByB = await b.get(`/api/users/${ua.id}`);
      expect(seenByB.status).toBe(200);
      expect(seenByB.body.username).toBe(ua.username);
      expect(seenByB.body).not.toHaveProperty('email');

      const seenByA = await a.get(`/api/users/${ua.id}`);
      expect(seenByA.body.email).toBe(ua.email);

      expect((await browser(t.app).get(`/api/users/${ua.id}`)).status).toBe(401);
      expect((await b.get('/api/users/00000000-0000-0000-0000-000000000000')).status).toBe(404);
      expect((await b.get('/api/users/not-a-uuid')).status).toBe(404);
    });

    it('lets users edit their own info, email, language and password', async () => {
      const u = newUser();
      const b = browser(t.app);
      await b.post('/api/auth/register').send(u);
      const res = await b.patch('/api/users/me').send({ firstName: 'Grace', email: `new.${u.email}`, language: 'fr' });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ firstName: 'Grace', email: `new.${u.email}`, language: 'fr' });

      expect((await b.patch('/api/users/me').send({ newPassword: 'brandnew123', currentPassword: 'nope' })).status).toBe(403);
      const ok = await b.patch('/api/users/me').send({ newPassword: 'brandnew123', currentPassword: u.password });
      expect(ok.status).toBe(200);
      expect((await b.get('/api/auth/me')).status).toBe(200);

      expect((await b.patch('/api/users/me').send({ id: 'someone-else' })).status).toBe(400);
    });

    it('accepts real images as avatars and refuses anything else', async () => {
      const b = browser(t.app);
      await b.post('/api/auth/register').send(newUser());
      const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#8a1538' } }).png().toBuffer();

      const up = await b.put('/api/users/me/avatar').attach('avatar', png, { filename: 'me.png', contentType: 'image/png' });
      expect(up.status).toBe(200);
      expect(up.body.avatarUrl).toMatch(/^\/api\/avatars\/[0-9a-f-]{36}\.webp$/);
      const img = await b.get(up.body.avatarUrl);
      expect(img.status).toBe(200);
      expect(img.headers['content-type']).toBe('image/webp');

      const fake = Buffer.from('<script>alert(1)</script>');
      const bad = await b.put('/api/users/me/avatar').attach('avatar', fake, { filename: 'x.png', contentType: 'image/png' });
      expect(bad.status).toBe(400);
      const html = await b.put('/api/users/me/avatar').attach('avatar', fake, { filename: 'x.html', contentType: 'text/html' });
      expect(html.status).toBe(400);
      const big = Buffer.alloc(3 * 1024 * 1024);
      const tooBig = await b.put('/api/users/me/avatar').attach('avatar', big, { filename: 'b.png', contentType: 'image/png' });
      expect(tooBig.status).toBe(413);

      expect((await b.get('/api/avatars/..%2F..%2Fetc%2Fpasswd')).status).toBe(404);
    });
  });

  describe('oauth', () => {
    it('lists no providers when none are configured and 404s unknown ones', async () => {
      const b = browser(t.app);
      expect((await b.get('/api/auth/providers')).body).toEqual({ providers: [] });
      expect((await b.get('/api/auth/oauth/github')).status).toBe(404);
    });
  });
});

describe.skipIf(!TEST_DB)('oauth redirects', () => {
  let t: Awaited<ReturnType<typeof testApp>>;
  beforeAll(async () => {
    t = await testApp({
      FORTYTWO_CLIENT_ID: 'id42',
      FORTYTWO_CLIENT_SECRET: 'secret42',
      GITHUB_CLIENT_ID: 'idgh',
      GITHUB_CLIENT_SECRET: 'secretgh',
    });
  });
  afterAll(() => t.close());

  it.each([
    ['42', 'https://api.intra.42.fr/oauth/authorize'],
    ['github', 'https://github.com/login/oauth/authorize'],
  ])('sends %s users to the provider with a state cookie', async (provider, url) => {
    const res = await browser(t.app).get(`/api/auth/oauth/${provider}`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toContain(url);
    const state = new URL(res.headers.location!).searchParams.get('state');
    expect(state).toBeTruthy();
    expect(res.headers['set-cookie']?.[0]).toContain(`oauth_state=${state}`);
  });

  it('refuses a callback whose state does not match', async () => {
    const res = await browser(t.app).get('/api/auth/oauth/github/callback?code=abc&state=forged');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('http://localhost:5173/login?error=oauth_denied');
  });
});
