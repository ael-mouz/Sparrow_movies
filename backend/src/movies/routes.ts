import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/session.js';
import { HttpError } from '../http/errors.js';
import { commentBody, commentJson, type CommentsRepo } from './comments.js';
import { imageUrl } from '../images/proxy.js';
import type { Library } from './library.js';
import type { PersonalRepo } from './personal.js';
import { movieCard, SORTS, type MovieRow, type MoviesRepo } from './repo.js';

export const PAGE_SIZE = 24;

const libraryQuery = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(200).default(1),
  sort: z.enum(Object.keys(SORTS) as [keyof typeof SORTS, ...(keyof typeof SORTS)[]]).optional(),
  order: z.enum(['asc', 'desc']).optional(),
  genre: z.string().trim().max(60).optional(),
  minRating: z.coerce.number().min(0).max(10).optional(),
  yearFrom: z.coerce.number().int().min(1850).max(2100).optional(),
  yearTo: z.coerce.number().int().min(1850).max(2100).optional(),
  playable: z.enum(['1']).optional(),
});

export function movieDetails(m: MovieRow, extra: { watched: boolean; commentCount: number; subtitles: string[]; personal?: unknown }) {
  return {
    ...movieCard({ ...m, watched: extra.watched }),
    summary: m.summary,
    runtimeMin: m.runtime_min,
    language: m.language,
    imdbId: m.imdb_id,
    trailerKey: m.trailer_key,
    releaseDate: m.release_date ? m.release_date.toISOString().slice(0, 10) : null,
    source: m.source,
    cast: {
      directors: m.cast_json.directors ?? [],
      directorIds: m.cast_json.directorIds ?? [],
      producers: m.cast_json.producers ?? [],
      actors: (m.cast_json.actors ?? []).map((a) => ({ ...a, photoUrl: imageUrl(a.photoUrl) })),
    },
    commentCount: extra.commentCount,
    subtitles: extra.subtitles,
    ...(extra.personal ? { personal: extra.personal } : {}),
  };
}

export interface MovieDeps {
  movies: MoviesRepo;
  comments: CommentsRepo;
  library: Library;
  subtitlesFor: (movieId: string) => Promise<string[]>;
  personal?: PersonalRepo;
}

export function movieRoutes({ movies, comments, library, subtitlesFor, personal }: MovieDeps) {
  const r = Router();
  r.use(['/library', '/movies', '/comments'], requireAuth);

  r.get('/library', async (req, res) => {
    const p = libraryQuery.parse(req.query);
    const q = p.q || undefined;
    const sort = p.sort ?? (q ? 'name' : 'popular');
    const order = p.order ?? (sort === 'name' ? 'asc' : 'desc');
    const result = await library.browse(
      { ...p, playable: p.playable === '1', q, sort, order, limit: PAGE_SIZE, offset: (p.page - 1) * PAGE_SIZE, userId: req.userId! },
      p.page,
    );
    res.json({ page: p.page, hasMore: result.hasMore, items: result.items.map(movieCard) });
  });

  r.get('/library/rows', async (req, res) => {
    const rows = await movies.rows(req.userId!, 20);
    res.json({
      rows: ['now_playing', 'free', 'upcoming', 'popular']
        .filter((id) => rows.get(id)?.length)
        .map((id) => ({ id, items: rows.get(id)!.map(movieCard) })),
    });
  });

  r.get('/library/genres', async (_req, res) => {
    res.json({ genres: await movies.genres() });
  });

  const loadMovie = async (id: string) => {
    const m = await movies.byId(id);
    if (!m) throw new HttpError(404, 'Movie not found');
    return m;
  };

  r.get('/movies/:id', async (req, res) => {
    let m = await loadMovie(String(req.params.id));
    if (!m.enriched_at) {
      await library.enrich(m);
      m = (await movies.byId(m.id))!;
    }
    res.json(
      movieDetails(m, {
        watched: await movies.isWatched(req.userId!, m.id),
        commentCount: await movies.commentCount(m.id),
        subtitles: await subtitlesFor(m.id),
        personal: personal ? await personal.state(req.userId!, m.id) : undefined,
      }),
    );
  });

  r.get('/movies/:id/comments', async (req, res) => {
    const m = await loadMovie(String(req.params.id));
    res.json({ comments: (await comments.forMovie(m.id)).map(commentJson) });
  });

  r.post('/movies/:id/comments', async (req, res) => {
    const m = await loadMovie(String(req.params.id));
    const { body } = z.object({ body: commentBody }).strict().parse(req.body);
    res.status(201).json(commentJson(await comments.create(m.id, req.userId!, body)));
  });

  const ownComment = async (id: string, userId: string) => {
    const c = await comments.byId(id);
    if (!c) throw new HttpError(404, 'Comment not found');
    if (c.user_id !== userId) throw new HttpError(403, 'You can only change your own comments');
    return c;
  };

  r.patch('/comments/:id', async (req, res) => {
    const c = await ownComment(String(req.params.id), req.userId!);
    const { body } = z.object({ body: commentBody }).strict().parse(req.body);
    res.json(commentJson(await comments.update(c.id, body)));
  });

  r.delete('/comments/:id', async (req, res) => {
    const c = await ownComment(String(req.params.id), req.userId!);
    await comments.delete(c.id);
    res.status(204).end();
  });

  return r;
}
