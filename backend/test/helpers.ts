import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { migrate } from '../src/db/migrate.js';
import { memoryMailer } from '../src/mail/mailer.js';
import type { MovieSource } from '../src/movies/sources/types.js';

export const TEST_DB = process.env.TEST_DATABASE_URL;
export const ORIGIN = 'http://localhost:5173';

/** A fresh app on its own Postgres schema, so test files never see each other's rows. */
export async function testApp(extraEnv: Record<string, string> = {}, sources: MovieSource[] = [], torrentHosts: string[] = []) {
  if (!TEST_DB) throw new Error('TEST_DATABASE_URL is not set');
  const schema = `test_${Math.random().toString(36).slice(2, 10)}`;
  const admin = new pg.Pool({ connectionString: TEST_DB, max: 1 });
  // extensions live in public; otherwise the first test schema would own them and others could not see them
  await admin.query('CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA public').catch(() => undefined);
  await admin.query('CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public').catch(() => undefined);
  await admin.query('CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public').catch(() => undefined);
  await admin.query(`CREATE SCHEMA ${schema}`);
  const db = new pg.Pool({ connectionString: TEST_DB, max: 5, options: `-c search_path=${schema},public` });
  await migrate(db);
  const storage = await mkdtemp(path.join(os.tmpdir(), 'hypertube-'));
  const env = loadEnv({ ...process.env, PUBLIC_URL: ORIGIN, STORAGE_DIR: storage, ...extraEnv });
  const mailer = memoryMailer();
  const { app, library, downloads, hub, setPort } = createApp({ env, db, mailer, sources, torrentHosts, noTrackers: true });
  return {
    app,
    library,
    downloads,
    hub,
    setPort,
    db,
    mailer,
    env,
    async close() {
      hub.close();
      await downloads.stopAll();
      await db.end();
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.end();
    },
  };
}

/** supertest agent that keeps cookies and sends our Origin, like the browser app does. */
export function browser(app: Parameters<typeof request.agent>[0]) {
  const agent = request.agent(app);
  return {
    agent,
    get: (url: string) => agent.get(url).set('Origin', ORIGIN),
    post: (url: string) => agent.post(url).set('Origin', ORIGIN),
    patch: (url: string) => agent.patch(url).set('Origin', ORIGIN),
    put: (url: string) => agent.put(url).set('Origin', ORIGIN),
    delete: (url: string) => agent.delete(url).set('Origin', ORIGIN),
  };
}

let n = 0;
export function newUser(overrides: Record<string, string> = {}) {
  n += 1;
  const id = `${Date.now().toString(36)}${n}`;
  return {
    email: `fan${id}@example.com`,
    username: `fan_${id}`,
    firstName: 'Ada',
    lastName: 'Lovelace',
    password: 'popcorn42cinema',
    ...overrides,
  };
}
