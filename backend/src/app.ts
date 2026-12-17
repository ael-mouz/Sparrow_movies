import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import type pg from 'pg';
import { oauthRoutes } from './auth/oauth.js';
import { authRoutes } from './auth/routes.js';
import { Sessions } from './auth/session.js';
import type { Env } from './config/env.js';
import { errorHandler, notFound } from './http/errors.js';
import { sameOrigin } from './http/security.js';
import type { Mailer } from './mail/mailer.js';
import { UsersRepo } from './users/repo.js';
import { multerErrors, userRoutes } from './users/routes.js';

export interface AppDeps {
  env: Env;
  db: pg.Pool;
  mailer: Mailer;
}

export function createApp({ env, db, mailer }: AppDeps) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const users = new UsersRepo(db);
  const sessions = new Sessions(env, users);

  app.get('/api/health', async (_req, res) => {
    let database = 'up';
    try {
      await db.query('SELECT 1');
    } catch {
      database = 'down';
    }
    res.json({ status: 'ok', database });
  });

  app.use('/api', sameOrigin(env.PUBLIC_URL), sessions.load);
  app.use('/api/auth', authRoutes({ env, db, users, sessions, mailer }), oauthRoutes({ env, users, sessions }));
  app.use('/api', userRoutes({ users, sessions, storageDir: env.STORAGE_DIR }), multerErrors);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
