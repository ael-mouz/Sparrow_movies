import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { TEST_DB, testApp } from './helpers.js';

describe('env', () => {
  it('refuses a short session secret', () => {
    expect(() => loadEnv({ SESSION_SECRET: 'short' })).toThrow(/SESSION_SECRET/);
  });
});

describe.skipIf(!TEST_DB)('app basics', () => {
  let t: Awaited<ReturnType<typeof testApp>>;
  beforeAll(async () => {
    t = await testApp();
  });
  afterAll(() => t.close());

  it('reports health', async () => {
    const res = await request(t.app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('returns JSON 404 for unknown routes', async () => {
    const res = await request(t.app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await request(t.app).post('/api/auth/login').set('content-type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
  });

  it('does not leak the framework header', async () => {
    const res = await request(t.app).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('reports errors as 200 + X-Error-Status for the web app only', async () => {
    const soft = await request(t.app).get('/api/auth/me').set('X-Soft-Errors', '1');
    expect(soft.status).toBe(200);
    expect(soft.headers['x-error-status']).toBe('401');
    expect(soft.body).toEqual({ error: 'Authentication required', status: 401 });
    const hard = await request(t.app).get('/api/auth/me');
    expect(hard.status).toBe(401);
  });

  it('refuses state-changing requests from another site', async () => {
    const res = await request(t.app).post('/api/auth/logout').set('Origin', 'https://evil.example');
    expect(res.status).toBe(403);
  });
});
