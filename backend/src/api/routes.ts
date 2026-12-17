import path from 'node:path';
import express, { Router, type RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { hashPassword, passwordSchema } from '../auth/password.js';
import type { Env } from '../config/env.js';
import { HttpError } from '../http/errors.js';
import type { CommentRow, CommentsRepo } from '../movies/comments.js';
import { commentBody } from '../movies/comments.js';
import type { MoviesRepo } from '../movies/repo.js';
import type { DownloadManager } from '../stream/manager.js';
import { removeAvatar, storeAvatar } from '../users/avatar.js';
import type { UsersRepo } from '../users/repo.js';
import { profileFields } from '../users/schemas.js';
import type { ApiClientsRepo } from './clients.js';
import { fetchPublicImage } from './safeFetchImage.js';

const TOKEN_TTL_S = 3600;
const AUDIENCE = 'hypertube-api';

export interface PublicApiDeps {
  env: Env;
  users: UsersRepo;
  movies: MoviesRepo;
  comments: CommentsRepo;
  clients: ApiClientsRepo;
  downloads: DownloadManager;
  /** fetches a remote picture; tests swap it */
  fetchImage?: (url: string) => Promise<Buffer>;
}

/**
 * Public REST API (subject III.4), mounted at /api/v1.
 * Auth: OAuth2 client credentials -> Bearer access token. Resources are nouns, methods are
 * verbs, every response carries a `_links.self`, and unsupported methods get 405 with `Allow`.
 */
export function publicApi({ env, users, movies, comments, clients, downloads, fetchImage = fetchPublicImage }: PublicApiDeps) {
  const r = Router();
  const avatarDir = path.join(env.STORAGE_DIR, 'avatars');
  const base = '/api/v1';
  const avatarUrl = (p: string | null) => (p ? `${env.PUBLIC_URL}/api/avatars/${p}` : null);

  const bearer: RequestHandler = (req, res, next) => {
    const m = /^Bearer ([A-Za-z0-9._-]+)$/.exec(req.get('authorization') ?? '');
    if (!m) {
      res.set('WWW-Authenticate', 'Bearer realm="hypertube"');
      return next(new HttpError(401, 'Missing access token'));
    }
    try {
      const claims = jwt.verify(m[1]!, env.SESSION_SECRET, { algorithms: ['HS256'], audience: AUDIENCE }) as { sub: string };
      req.userId = claims.sub;
      next();
    } catch {
      res.set('WWW-Authenticate', 'Bearer realm="hypertube", error="invalid_token"');
      next(new HttpError(401, 'Invalid or expired access token'));
    }
  };

  /** Registers a resource path; any method not listed answers 405 with an Allow header. */
  const resource = (p: string, handlers: Partial<Record<'get' | 'post' | 'patch' | 'delete', RequestHandler[]>>) => {
    const allow = Object.keys(handlers).map((m) => m.toUpperCase());
    if (allow.includes('GET')) allow.push('HEAD');
    for (const [method, hs] of Object.entries(handlers)) r[method as 'get'](p, ...hs!);
    r.all(p, (_req, res, next) => {
      res.set('Allow', allow.join(', '));
      next(new HttpError(405, 'Method not allowed'));
    });
  };

  const commentOut = (c: CommentRow) => ({
    id: c.id,
    comment: c.body,
    username: c.username,
    movie_id: c.movie_id,
    date: c.created_at,
    _links: { self: { href: `${base}/comments/${c.id}` }, movie: { href: `${base}/movies/${c.movie_id}` } },
  });

  // ---------------------------------------------------------------- OAuth2

  resource('/oauth/token', {
    post: [
      express.urlencoded({ extended: false, limit: '10kb' }),
      async (req, res) => {
        res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
        let { client_id, client_secret } = (req.body ?? {}) as Record<string, unknown>;
        const basic = /^Basic ([A-Za-z0-9+/=]+)$/.exec(req.get('authorization') ?? '');
        if (basic) {
          const [id, secret] = Buffer.from(basic[1]!, 'base64').toString().split(':');
          client_id = decodeURIComponent(id ?? '');
          client_secret = decodeURIComponent(secret ?? '');
        }
        const grant = (req.body as Record<string, unknown> | undefined)?.grant_type ?? 'client_credentials';
        if (grant !== 'client_credentials') {
          res.status(400).json({ error: 'unsupported_grant_type' });
          return;
        }
        if (typeof client_id !== 'string' || typeof client_secret !== 'string' || client_id.length > 100 || client_secret.length > 100) {
          res.status(400).json({ error: 'invalid_request', error_description: 'client_id and client_secret are required' });
          return;
        }
        const userId = await clients.verify(client_id, client_secret);
        if (!userId) {
          res.status(401).set('WWW-Authenticate', 'Basic realm="hypertube"').json({ error: 'invalid_client' });
          return;
        }
        const token = jwt.sign({ sub: userId, client_id }, env.SESSION_SECRET, {
          algorithm: 'HS256',
          audience: AUDIENCE,
          expiresIn: TOKEN_TTL_S,
        });
        res.json({ access_token: token, token_type: 'Bearer', expires_in: TOKEN_TTL_S });
      },
    ],
  });

  // ---------------------------------------------------------------- users

  const pageQuery = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
  });

  resource('/users', {
    get: [
      bearer,
      async (req, res) => {
        const { limit, offset } = pageQuery.parse(req.query);
        const list = await users.list(limit, offset);
        res.json({
          users: list.map((u) => ({ id: u.id, username: u.username, _links: { self: { href: `${base}/users/${u.id}` } } })),
          _links: { self: { href: `${base}/users?limit=${limit}&offset=${offset}` } },
        });
      },
    ],
  });

  const patchUser = z
    .object({
      username: profileFields.username,
      email: profileFields.email,
      password: passwordSchema,
      profile_picture_url: z.url().max(2000).nullable(),
    })
    .partial()
    .strict();

  resource('/users/:id', {
    get: [
      bearer,
      async (req, res) => {
        const u = await users.byId(String(req.params.id));
        if (!u) throw new HttpError(404, 'User not found');
        res.json({
          id: u.id,
          username: u.username,
          profile_picture_url: avatarUrl(u.avatar_path),
          ...(u.id === req.userId ? { email: u.email } : {}),
          _links: { self: { href: `${base}/users/${u.id}` } },
        });
      },
    ],
    patch: [
      bearer,
      async (req, res) => {
        const target = await users.byId(String(req.params.id));
        if (!target) throw new HttpError(404, 'User not found');
        if (target.id !== req.userId) throw new HttpError(403, 'You can only update your own profile');
        const body = patchUser.parse(req.body);
        if (body.email) {
          const other = await users.byEmail(body.email);
          if (other && other.id !== target.id) throw new HttpError(409, 'This email is already registered');
        }
        if (body.username) {
          const other = await users.byUsername(body.username);
          if (other && other.id !== target.id) throw new HttpError(409, 'This username is taken');
        }
        let avatarPath: string | null | undefined;
        if (body.profile_picture_url === null) avatarPath = null;
        else if (body.profile_picture_url) {
          let image: Buffer;
          try {
            image = await fetchImage(body.profile_picture_url);
          } catch (err) {
            throw new HttpError(400, (err as Error).message);
          }
          avatarPath = await storeAvatar(avatarDir, image);
        }
        const updated = await users.update(target.id, {
          username: body.username,
          email: body.email,
          passwordHash: body.password ? await hashPassword(body.password) : undefined,
          avatarPath,
        });
        if (avatarPath !== undefined) await removeAvatar(avatarDir, target.avatar_path);
        res.json({
          id: updated.id,
          username: updated.username,
          email: updated.email,
          profile_picture_url: avatarUrl(updated.avatar_path),
          _links: { self: { href: `${base}/users/${updated.id}` } },
        });
      },
    ],
  });

  // ---------------------------------------------------------------- movies

  resource('/movies', {
    // the front page: public, top movies
    get: [
      async (req, res) => {
        const { limit, offset } = pageQuery.parse(req.query);
        const { items } = await movies.library({ sort: 'popular', order: 'desc', limit, offset, userId: '00000000-0000-0000-0000-000000000000' });
        res.json({
          movies: items.map((m) => ({ id: m.id, name: m.title, _links: { self: { href: `${base}/movies/${m.id}` } } })),
          _links: { self: { href: `${base}/movies?limit=${limit}&offset=${offset}` } },
        });
      },
    ],
  });

  resource('/movies/:id', {
    get: [
      bearer,
      async (req, res) => {
        const m = await movies.byId(String(req.params.id));
        if (!m) throw new HttpError(404, 'Movie not found');
        res.json({
          id: m.id,
          name: m.title,
          imdb_rating: m.rating === null ? null : Number(m.rating),
          production_year: m.year,
          length: m.runtime_min,
          available_subtitles: await downloads.subtitleLanguages(m.id),
          number_of_comments: await movies.commentCount(m.id),
          summary: m.summary,
          cover_url: m.cover_url,
          genres: m.genres,
          _links: { self: { href: `${base}/movies/${m.id}` }, comments: { href: `${base}/movies/${m.id}/comments` } },
        });
      },
    ],
  });

  const createComment = z.object({ comment: commentBody, movie_id: z.uuid().optional() }).strict();

  async function postComment(movieId: string | undefined, userId: string, body: z.infer<typeof createComment>) {
    const id = movieId ?? body.movie_id;
    if (!id) throw new HttpError(400, 'movie_id is required');
    if (movieId && body.movie_id && body.movie_id !== movieId) throw new HttpError(400, 'movie_id does not match the URL');
    const m = await movies.byId(id);
    if (!m) throw new HttpError(404, 'Movie not found');
    return comments.create(m.id, userId, body.comment);
  }

  resource('/movies/:id/comments', {
    get: [
      bearer,
      async (req, res) => {
        const m = await movies.byId(String(req.params.id));
        if (!m) throw new HttpError(404, 'Movie not found');
        res.json({ comments: (await comments.forMovie(m.id)).map(commentOut), _links: { self: { href: `${base}/movies/${m.id}/comments` } } });
      },
    ],
    post: [
      bearer,
      async (req, res) => {
        const c = await postComment(String(req.params.id), req.userId!, createComment.parse(req.body));
        res.status(201).location(`${base}/comments/${c.id}`).json(commentOut(c));
      },
    ],
  });

  // ---------------------------------------------------------------- comments

  resource('/comments', {
    get: [
      bearer,
      async (req, res) => {
        const { limit, offset } = pageQuery.parse(req.query);
        res.json({ comments: (await comments.latest(limit, offset)).map(commentOut), _links: { self: { href: `${base}/comments?limit=${limit}&offset=${offset}` } } });
      },
    ],
    post: [
      bearer,
      async (req, res) => {
        const c = await postComment(undefined, req.userId!, createComment.parse(req.body));
        res.status(201).location(`${base}/comments/${c.id}`).json(commentOut(c));
      },
    ],
  });

  const loadComment = async (id: string) => {
    const c = await comments.byId(id);
    if (!c) throw new HttpError(404, 'Comment not found');
    return c;
  };
  const patchComment = z.object({ comment: commentBody, username: z.string().max(30).optional() }).strict();

  resource('/comments/:id', {
    get: [
      bearer,
      async (req, res) => {
        res.json(commentOut(await loadComment(String(req.params.id))));
      },
    ],
    patch: [
      bearer,
      async (req, res) => {
        const c = await loadComment(String(req.params.id));
        if (c.user_id !== req.userId) throw new HttpError(403, 'You can only change your own comments');
        const body = patchComment.parse(req.body);
        if (body.username && body.username.toLowerCase() !== c.username.toLowerCase()) {
          throw new HttpError(403, 'username must be the comment author');
        }
        res.json(commentOut(await comments.update(c.id, body.comment)));
      },
    ],
    delete: [
      bearer,
      async (req, res) => {
        const c = await loadComment(String(req.params.id));
        if (c.user_id !== req.userId) throw new HttpError(403, 'You can only delete your own comments');
        await comments.delete(c.id);
        res.status(204).end();
      },
    ],
  });

  return r;
}
