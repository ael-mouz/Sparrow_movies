import compression from 'compression';
import cookieParser from 'cookie-parser';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type pg from 'pg';
import { apiClientRoutes } from './api/clientRoutes.js';
import { ApiClientsRepo } from './api/clients.js';
import { publicApi } from './api/routes.js';
import { oauthRoutes } from './auth/oauth.js';
import { authRoutes } from './auth/routes.js';
import { Sessions } from './auth/session.js';
import type { Env } from './config/env.js';
import { errorHandler, notFound } from './http/errors.js';
import { imageRoutes } from './images/proxy.js';
import { sameOrigin } from './http/security.js';
import type { Mailer } from './mail/mailer.js';
import { CommentsRepo } from './movies/comments.js';
import { Library } from './movies/library.js';
import { Extras } from './movies/extras.js';
import { Tmdb, TmdbSource } from './movies/metadata/tmdb.js';
import { MoviesRepo } from './movies/repo.js';
import { movieRoutes } from './movies/routes.js';
import { PersonalRepo } from './movies/personal.js';
import { personalRoutes } from './movies/personalRoutes.js';
import { ArchiveSource } from './movies/sources/archive.js';
import { BlenderSource } from './movies/sources/blender.js';
import { PublicDomainTorrentsSource } from './movies/sources/publicdomaintorrents.js';
import type { MovieSource } from './movies/sources/types.js';
import { DownloadManager } from './stream/manager.js';
import { openSubtitles } from './stream/opensubtitles.js';
import { streamRoutes } from './stream/routes.js';
import { RoomHub } from './rooms/realtime.js';
import { RoomsRepo } from './rooms/repo.js';
import { roomRoutes } from './rooms/routes.js';
import { UsersRepo } from './users/repo.js';
import { multerErrors, userRoutes } from './users/routes.js';

export interface AppDeps {
  env: Env;
  db: pg.Pool;
  mailer: Mailer;
  /** defaults to archive.org, the Blender open films and Public Domain Torrents; tests pass fakes */
  sources?: MovieSource[];
  /** hosts .torrent files may come from; defaults to the real sources */
  torrentHosts?: string[];
  noTrackers?: boolean;
  fetchImage?: (url: string) => Promise<Buffer>;
}

export function createApp({ env, db, mailer, sources, torrentHosts, noTrackers, fetchImage }: AppDeps) {
  const app = express();
  // visitors reach us through Vercel and Railway's edge: count their real address, not the proxy's,
  // so rate limits apply per person instead of to everyone at once
  app.set('trust proxy', env.NODE_ENV === 'production' ? 2 : 1);
  app.disable('x-powered-by');
  app.use(helmet());
  // JSON and subtitles compressed; video, pictures and live sockets are left alone
  app.use(
    compression({
      filter: (req, res) => !/^\/api\/(stream|img)/.test(req.path) && !String(res.getHeader('Content-Type') ?? '').startsWith('video/') && compression.filter(req, res),
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const users = new UsersRepo(db);
  const sessions = new Sessions(env, users);
  const movies = new MoviesRepo(db);
  const comments = new CommentsRepo(db);
  const tmdb = env.TMDB_API_KEY ? new Tmdb(env.TMDB_API_KEY) : null;
  const library = new Library(
    movies,
    sources ?? [new ArchiveSource(), new BlenderSource(), new PublicDomainTorrentsSource(), ...(tmdb ? [new TmdbSource(tmdb)] : [])],
    tmdb,
  );
  const downloads = new DownloadManager(db, {
    storageDir: env.STORAGE_DIR,
    allowedTorrentHosts: torrentHosts ?? [
      'archive.org',
      'webtorrent.io',
      'publicdomaintorrents.com',
      'publicdomaintorrents.info',
      ...(env.NODE_ENV !== 'production' && env.DEV_TORRENT_HOSTS ? env.DEV_TORRENT_HOSTS.split(',').map((h) => h.trim()) : []),
    ],
    noTrackers,
    maxStorageBytes: env.STORAGE_MAX_GB * 1024 ** 3,
  });
  const stream = streamRoutes({
    directArchive: env.DIRECT_PLAYBACK === 'archive',
    movies,
    users,
    downloads,
    fetchSubtitles: env.OPENSUBTITLES_API_KEY ? openSubtitles(env.OPENSUBTITLES_API_KEY, downloads) : undefined,
    media: {
      sign: (u, m) => sessions.mediaToken(u, m),
      verify: (t, m) => sessions.verifyMediaToken(t, m),
      origin: new URL(env.PUBLIC_URL).origin,
    },
  });
  app.use(stream.internal);
  const clients = new ApiClientsRepo(db);
  const rooms = new RoomsRepo(db);
  const hub = new RoomHub(rooms, sessions, async (id) => (await users.byId(id))?.username, [new URL(env.PUBLIC_URL).origin]);

  app.get('/api/health', async (_req, res) => {
    let database = 'up';
    try {
      await db.query('SELECT 1');
    } catch {
      database = 'down';
    }
    res.json({ status: 'ok', database });
  });

  // what the landing page counts: no login, nothing personal
  let statsCache: { at: number; body: unknown } | null = null;
  app.get('/api/stats', async (_req, res) => {
    if (!statsCache || statsCache.at < Date.now()) {
      const { rows } = await db.query<{ now_playing: string; upcoming: string; free: string }>(
        `SELECT (SELECT count(*) FROM movie_lists WHERE list = 'now_playing') AS now_playing,
                (SELECT count(*) FROM movies WHERE release_date > now() AND source = 'tmdb') AS upcoming,
                (SELECT count(*) FROM movies WHERE torrent_url IS NOT NULL AND NOT hidden) AS free`,
      );
      const r = rows[0]!;
      statsCache = { at: Date.now() + 10 * 60_000, body: { nowPlaying: Number(r.now_playing), upcoming: Number(r.upcoming), free: Number(r.free) } };
    }
    res.set('Cache-Control', 'public, max-age=600, s-maxage=600').json(statsCache.body);
  });

  // public REST API: Bearer tokens only, no cookies
  app.use(
    '/api/v1',
    rateLimit({ windowMs: 60_000, limit: env.NODE_ENV === 'test' ? 10_000 : 120, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many requests, slow down' } }),
  );
  app.use('/api/v1', publicApi({ env, users, movies, comments, clients, downloads, fetchImage }));

  app.use('/api', imageRoutes(env.STORAGE_DIR));
  app.use('/api', sameOrigin(env.PUBLIC_URL), sessions.load);
  app.use('/api/auth', authRoutes({ env, db, users, sessions, mailer }), oauthRoutes({ env, users, sessions }));
  app.use('/api', userRoutes({ users, sessions, storageDir: env.STORAGE_DIR }), multerErrors);
  const personal = new PersonalRepo(db);
  app.use('/api', personalRoutes({ movies, personal, tmdb }));
  const extras = new Extras(db, movies, tmdb, env.OMDB_API_KEY ?? null);
  app.use('/api', movieRoutes({ movies, comments, library, personal, extras, subtitlesFor: (id) => downloads.subtitleLanguages(id) }));
  app.use('/api', stream.api);
  app.use('/api', apiClientRoutes(clients));
  app.use('/api', roomRoutes({ rooms, movies, sessions, hub }));

  app.use(notFound);
  app.use(errorHandler);
  return { app, library, downloads, hub, setPort: stream.setPort };
}
