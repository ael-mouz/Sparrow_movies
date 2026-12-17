import request from 'supertest';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MovieSource, SourceMovie } from '../src/movies/sources/types.js';
import { browser, newUser, TEST_DB, testApp } from './helpers.js';

const films: SourceMovie[] = [1, 2, 3].map((i) => ({
  source: 'archive',
  sourceId: `f${i}`,
  title: `Classic ${i}`,
  year: 1930 + i,
  summary: null,
  coverUrl: null,
  genres: ['Drama'],
  torrentUrl: `https://archive.org/download/f${i}/f${i}_archive.torrent`,
  popularity: i * 10,
}));
const source: MovieSource = { name: 'archive', popular: async () => films, search: async () => [] };

describe.skipIf(!TEST_DB)('public REST API', () => {
  let t: Awaited<ReturnType<typeof testApp>>;
  let tokenA: string;
  let tokenB: string;
  let userA: { id: string; username: string; email: string };
  let movieId: string;
  const api = () => request(t.app);

  async function clientFor() {
    const b = browser(t.app);
    const me = (await b.post('/api/auth/register').send(newUser())).body;
    const creds = (await b.post('/api/api-clients')).body;
    return { b, me, creds };
  }

  beforeAll(async () => {
    t = await testApp({}, [source]);
    await t.library.refreshCatalog();
    const a = await clientFor();
    const bb = await clientFor();
    userA = a.me;
    tokenA = (await api().post('/api/v1/oauth/token').type('form').send({ grant_type: 'client_credentials', client_id: a.creds.clientId, client_secret: a.creds.clientSecret })).body.access_token;
    tokenB = (await api().post('/api/v1/oauth/token').auth(bb.creds.clientId, bb.creds.clientSecret).send()).body.access_token;
    movieId = (await api().get('/api/v1/movies')).body.movies[0].id;
  });
  afterAll(() => t.close());

  describe('POST /oauth/token', () => {
    it('issues a Bearer token for valid client credentials (form body or Basic auth)', () => {
      expect(tokenA).toMatch(/^ey/);
      expect(tokenB).toMatch(/^ey/);
    });

    it('refuses bad credentials and other grants', async () => {
      const bad = await api().post('/api/v1/oauth/token').send({ client_id: 'ht_x', client_secret: 'nope' });
      expect(bad.status).toBe(401);
      expect(bad.body).toEqual({ error: 'invalid_client' });
      expect((await api().post('/api/v1/oauth/token').send({ grant_type: 'password' })).status).toBe(400);
      expect((await api().post('/api/v1/oauth/token').send({})).status).toBe(400);
      expect((await api().get('/api/v1/oauth/token')).status).toBe(405);
    });
  });

  it('serves the front page without a token: top movies with id and name', async () => {
    const res = await api().get('/api/v1/movies');
    expect(res.status).toBe(200);
    expect(res.body.movies.map((m: { name: string }) => m.name)).toEqual(['Classic 3', 'Classic 2', 'Classic 1']);
    expect(res.body.movies[0]).toEqual({ id: expect.any(String), name: 'Classic 3', _links: { self: { href: `/api/v1/movies/${res.body.movies[0].id}` } } });
  });

  it('requires a valid token everywhere else', async () => {
    for (const path of ['/api/v1/users', `/api/v1/users/${userA.id}`, `/api/v1/movies/${movieId}`, '/api/v1/comments']) {
      const res = await api().get(path);
      expect(res.status).toBe(401);
      expect(res.headers['www-authenticate']).toContain('Bearer');
    }
    expect((await api().get('/api/v1/users').set('Authorization', 'Bearer not.a.token')).status).toBe(401);
  });

  it('does not accept the browser session cookie as API auth', async () => {
    const b = browser(t.app);
    await b.post('/api/auth/register').send(newUser());
    expect((await b.get('/api/v1/users')).status).toBe(401);
  });

  describe('users', () => {
    it('lists users with id and username only', async () => {
      const res = await api().get('/api/v1/users').auth(tokenA, { type: 'bearer' });
      expect(res.status).toBe(200);
      const a = res.body.users.find((u: { id: string }) => u.id === userA.id);
      expect(Object.keys(a).sort()).toEqual(['_links', 'id', 'username']);
    });

    it('shows the email only to the profile owner', async () => {
      const own = await api().get(`/api/v1/users/${userA.id}`).auth(tokenA, { type: 'bearer' });
      expect(own.body).toMatchObject({ id: userA.id, username: userA.username, email: userA.email, profile_picture_url: null });
      const other = await api().get(`/api/v1/users/${userA.id}`).auth(tokenB, { type: 'bearer' });
      expect(other.body).not.toHaveProperty('email');
      expect((await api().get('/api/v1/users/nope').auth(tokenB, { type: 'bearer' })).status).toBe(404);
    });

    it('lets users update only their own profile (403 otherwise)', async () => {
      const forbidden = await api().patch(`/api/v1/users/${userA.id}`).auth(tokenB, { type: 'bearer' }).send({ username: 'hijack' });
      expect(forbidden.status).toBe(403);
      const ok = await api().patch(`/api/v1/users/${userA.id}`).auth(tokenA, { type: 'bearer' }).send({ username: `renamed_${Date.now()}`, password: 'another12345' });
      expect(ok.status).toBe(200);
      expect(ok.body.username).toMatch(/^renamed_/);
      expect((await api().patch(`/api/v1/users/${userA.id}`).auth(tokenA, { type: 'bearer' }).send({ email: 'bad' })).status).toBe(400);
      expect((await api().patch(`/api/v1/users/${userA.id}`).auth(tokenA, { type: 'bearer' }).send({ role: 'admin' })).status).toBe(400);
      expect((await api().delete(`/api/v1/users/${userA.id}`).auth(tokenA, { type: 'bearer' })).status).toBe(405);
    });

    it('sets the profile picture from a URL, re-encoded', async () => {
      const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#2fb8b0' } }).png().toBuffer();
      const t2 = await testApp({}, [], []);
      // swap the fetcher on a fresh app so no real network is used
      const { createApp } = await import('../src/app.js');
      const { app } = createApp({ env: t2.env, db: t2.db, mailer: t2.mailer, fetchImage: async () => png });
      const b = browser(app);
      const me = (await b.post('/api/auth/register').send(newUser())).body;
      const creds = (await b.post('/api/api-clients')).body;
      const token = (await request(app).post('/api/v1/oauth/token').send({ client_id: creds.clientId, client_secret: creds.clientSecret })).body.access_token;
      const res = await request(app).patch(`/api/v1/users/${me.id}`).auth(token, { type: 'bearer' }).send({ profile_picture_url: 'https://example.org/me.png' });
      expect(res.status).toBe(200);
      expect(res.body.profile_picture_url).toMatch(/\/api\/avatars\/[0-9a-f-]{36}\.webp$/);
      await t2.close();
    });
  });

  describe('movies and comments', () => {
    let commentId: string;

    it('returns everything known about a movie', async () => {
      const res = await api().get(`/api/v1/movies/${movieId}`).auth(tokenA, { type: 'bearer' });
      expect(res.body).toMatchObject({ id: movieId, name: 'Classic 3', imdb_rating: null, production_year: 1933, length: null, available_subtitles: [], number_of_comments: 0 });
    });

    it('creates comments through both routes and fills in author and date', async () => {
      const a = await api().post('/api/v1/comments').auth(tokenA, { type: 'bearer' }).send({ comment: 'A classic.', movie_id: movieId });
      expect(a.status).toBe(201);
      expect(a.headers.location).toBe(`/api/v1/comments/${a.body.id}`);
      expect(a.body).toMatchObject({ comment: 'A classic.', movie_id: movieId, date: expect.any(String) });
      commentId = a.body.id;
      const b = await api().post(`/api/v1/movies/${movieId}/comments`).auth(tokenB, { type: 'bearer' }).send({ comment: 'Agreed.' });
      expect(b.status).toBe(201);
      expect((await api().post('/api/v1/comments').auth(tokenA, { type: 'bearer' }).send({ comment: 'x' })).status).toBe(400);
      expect((await api().post('/api/v1/comments').auth(tokenA, { type: 'bearer' }).send({ comment: 'x', movie_id: '00000000-0000-0000-0000-000000000000' })).status).toBe(404);
      expect((await api().get(`/api/v1/movies/${movieId}`).auth(tokenA, { type: 'bearer' })).body.number_of_comments).toBe(2);
    });

    it('lists latest comments and single comments with author username', async () => {
      const list = await api().get('/api/v1/comments').auth(tokenB, { type: 'bearer' });
      expect(list.body.comments[0]).toMatchObject({ comment: 'Agreed.', username: expect.any(String), id: expect.any(String), date: expect.any(String) });
      const byMovie = await api().get(`/api/v1/movies/${movieId}/comments`).auth(tokenB, { type: 'bearer' });
      expect(byMovie.body.comments).toHaveLength(2);
      const one = await api().get(`/api/v1/comments/${commentId}`).auth(tokenB, { type: 'bearer' });
      expect(one.body).toMatchObject({ id: commentId, comment: 'A classic.' });
    });

    it('lets only the author edit or delete a comment', async () => {
      expect((await api().patch(`/api/v1/comments/${commentId}`).auth(tokenB, { type: 'bearer' }).send({ comment: 'mine now' })).status).toBe(403);
      expect((await api().delete(`/api/v1/comments/${commentId}`).auth(tokenB, { type: 'bearer' })).status).toBe(403);
      const ok = await api().patch(`/api/v1/comments/${commentId}`).auth(tokenA, { type: 'bearer' }).send({ comment: 'Still a classic.' });
      expect(ok.body.comment).toBe('Still a classic.');
      expect((await api().delete(`/api/v1/comments/${commentId}`).auth(tokenA, { type: 'bearer' })).status).toBe(204);
      expect((await api().get(`/api/v1/comments/${commentId}`).auth(tokenA, { type: 'bearer' })).status).toBe(404);
    });
  });

  it('answers 405 with Allow for unsupported methods and 404 for unknown routes', async () => {
    const res = await api().put('/api/v1/movies').auth(tokenA, { type: 'bearer' });
    expect(res.status).toBe(405);
    expect(res.headers.allow).toBe('GET, HEAD');
    expect((await api().delete('/api/v1/comments').auth(tokenA, { type: 'bearer' })).status).toBe(405);
    expect((await api().get('/api/v1/nothing').auth(tokenA, { type: 'bearer' })).status).toBe(404);
  });

  it('lets users manage their API clients from the website', async () => {
    const b = browser(t.app);
    await b.post('/api/auth/register').send(newUser());
    const created = await b.post('/api/api-clients');
    expect(created.body).toEqual({ clientId: expect.stringMatching(/^ht_/), clientSecret: expect.any(String) });
    const list = await b.get('/api/api-clients');
    expect(list.body.clients).toEqual([{ clientId: created.body.clientId, createdAt: expect.any(String) }]);
    expect((await b.delete(`/api/api-clients/${created.body.clientId}`)).status).toBe(204);
    const revoked = await api().post('/api/v1/oauth/token').send({ client_id: created.body.clientId, client_secret: created.body.clientSecret });
    expect(revoked.status).toBe(401);
  });
});
