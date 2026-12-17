import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/session.js';
import { HttpError } from '../http/errors.js';
import { commentBody, commentJson, type CommentsRepo } from './comments.js';
import { imageUrl } from '../images/proxy.js';
import type { Extras } from './extras.js';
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
    coverUrl: imageUrl(m.cover_url),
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
      actors: (m.cast_json.actors ?? []).map((a) => ({ ...a, photoUrl: imageUrl(a.photoUrl, 185) })),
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
  extras?: Extras;
}

export function movieRoutes({ movies, comments, library, subtitlesFor, personal, extras }: MovieDeps) {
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
    res.json({ page: p.page, hasMore: result.hasMore, fuzzy: result.fuzzy ?? false, items: result.items.map(movieCard) });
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
    const [watched, commentCount, subtitles, mine] = await Promise.all([
      movies.isWatched(req.userId!, m.id),
      movies.commentCount(m.id),
      subtitlesFor(m.id),
      personal ? personal.state(req.userId!, m.id) : undefined,
    ]);
    res.json(movieDetails(m, { watched, commentCount, subtitles, personal: mine }));
  });

  r.get('/movies/:id/extras', async (req, res) => {
    const m = await loadMovie(String(req.params.id));
    const body = extras ? await extras.get(m) : null;
    if (!body) return void res.json({ extras: null });
    const t = body.tmdb;
    const related = t.related.length ? await movies.bySource('tmdb', t.related.map((x) => x.sourceId)) : new Map();
    res.set('Cache-Control', 'private, max-age=3600').json({
      extras: {
        ...t,
        companies: t.companies.map((c) => ({ ...c, logoUrl: imageUrl(c.logoUrl, 185) })),
        collection: t.collection ? { ...t.collection, posterUrl: imageUrl(t.collection.posterUrl, 342) } : null,
        gallery: t.gallery.map((g) => imageUrl(g, 1280)).filter(Boolean),
        providers: t.providers
          ? {
              ...t.providers,
              ...Object.fromEntries(
                (['stream', 'free', 'rent', 'buy'] as const).map((k) => [k, t.providers![k].map((p) => ({ ...p, logoUrl: imageUrl(p.logoUrl, 185) }))]),
              ),
            }
          : null,
        related: t.related.flatMap((x) => {
          const row = related.get(x.sourceId);
          return row && row.id !== m.id && !row.hidden ? [movieCard(row)] : [];
        }),
        omdb: body.omdb,
        wiki: body.wiki,
      },
    });
  });

  r.get('/library/suggest', async (req, res) => {
    const { q } = z.object({ q: z.string().trim().min(1).max(100) }).parse(req.query);
    const rows = await movies.suggest(q, 8);
    // warm the catalog for the full search, without making the person wait for it
    if (q.length >= 3) void library.searchSources(q, 1).catch(() => undefined);
    res.json({ items: rows.map((m) => ({ ...movieCard(m), people: m.cast_json.directors?.slice(0, 1) ?? [] })) });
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
