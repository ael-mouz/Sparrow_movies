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
import { CommentsRepo } from './movies/comments.js';
import { Library } from './movies/library.js';
import { Tmdb } from './movies/metadata/tmdb.js';
import { MoviesRepo } from './movies/repo.js';
import { movieRoutes } from './movies/routes.js';
import { ArchiveSource } from './movies/sources/archive.js';
import { LegitTorrentsSource } from './movies/sources/legittorrents.js';
import type { MovieSource } from './movies/sources/types.js';
import { UsersRepo } from './users/repo.js';
import { multerErrors, userRoutes } from './users/routes.js';

export interface AppDeps {
  env: Env;
  db: pg.Pool;
  mailer: Mailer;
  /** defaults to archive.org + LegitTorrents; tests pass fakes */
  sources?: MovieSource[];
}

export function createApp({ env, db, mailer, sources }: AppDeps) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const users = new UsersRepo(db);
  const sessions = new Sessions(env, users);
  const movies = new MoviesRepo(db);
  const comments = new CommentsRepo(db);
  const library = new Library(
    movies,
    sources ?? [new ArchiveSource(), new LegitTorrentsSource()],
    env.TMDB_API_KEY ? new Tmdb(env.TMDB_API_KEY) : null,
  );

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
  app.use('/api', movieRoutes({ movies, comments, library, subtitlesFor: async () => [] }));

  app.use(notFound);
  app.use(errorHandler);
  return { app, library };
}
