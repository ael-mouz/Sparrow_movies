import express from 'express';
import helmet from 'helmet';
import type pg from 'pg';
import type { Env } from './config/env.js';
import { errorHandler, notFound } from './http/errors.js';

export interface AppDeps {
  env: Env;
  db?: pg.Pool;
}

export function createApp({ env, db }: AppDeps) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', async (_req, res) => {
    let database = 'unknown';
    if (db) {
      try {
        await db.query('SELECT 1');
        database = 'up';
      } catch {
        database = 'down';
      }
    }
    res.json({ status: 'ok', env: env.NODE_ENV, database });
  });

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
