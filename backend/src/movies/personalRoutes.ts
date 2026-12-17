import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/session.js';
import { HttpError } from '../http/errors.js';
import { imageUrl } from '../images/proxy.js';
import type { Tmdb } from './metadata/tmdb.js';
import type { PersonalRepo } from './personal.js';
import { movieCard, type MoviesRepo } from './repo.js';

const PEOPLE_CACHE_MS = 24 * 60 * 60_000;
const day = (d = new Date()) => d.toISOString().slice(0, 10);

export function personalRoutes({ movies, personal, tmdb }: { movies: MoviesRepo; personal: PersonalRepo; tmdb: Tmdb | null }) {
  const r = Router();
  r.use(['/me', '/movies', '/people', '/library'], requireAuth);
  const people = new Map<number, { at: number; body: unknown }>();

  const movie = async (id: string) => {
    const m = await movies.byId(id);
    if (!m) throw new HttpError(404, 'Movie not found');
    return m;
  };

  r.put('/movies/:id/watchlist', async (req, res) => {
    const m = await movie(String(req.params.id));
    const { remind } = z.object({ remind: z.boolean().default(false) }).strict().parse(req.body ?? {});
    await personal.setWatchlist(req.userId!, m.id, true, remind);
    res.status(204).end();
  });

  r.delete('/movies/:id/watchlist', async (req, res) => {
    const m = await movie(String(req.params.id));
    await personal.setWatchlist(req.userId!, m.id, false);
    res.status(204).end();
  });

  r.put('/movies/:id/rating', async (req, res) => {
    const m = await movie(String(req.params.id));
    const { stars } = z.object({ stars: z.number().int().min(1).max(5).nullable() }).strict().parse(req.body);
    await personal.rate(req.userId!, m.id, stars);
    res.json((await personal.state(req.userId!, m.id)).community);
  });

  r.put('/movies/:id/progress', async (req, res) => {
    const m = await movie(String(req.params.id));
    const p = z
      .object({
        position: z.number().min(0).max(24 * 3600),
        duration: z.number().min(0).max(24 * 3600),
        seat: z.string().regex(/^[A-Z]\d{1,2}$/).nullish(),
        roomId: z.uuid().nullish(),
      })
      .strict()
      .parse(req.body);
    if (!m.torrent_url) throw new HttpError(422, 'Only the trailer of this film is available');
    await personal.saveProgress(req.userId!, m.id, p);
    res.status(204).end();
  });

  r.get('/me/watchlist', async (req, res) => {
    res.json({ items: (await personal.watchlist(req.userId!)).map((m) => ({ ...movieCard(m), remind: m.remind, releaseDate: m.release_date ? day(m.release_date) : null })) });
  });

  r.get('/me/continue', async (req, res) => {
    res.json({ items: (await personal.continueWatching(req.userId!)).map((m) => ({ ...movieCard(m), progress: { position: m.position_s, duration: m.duration_s } })) });
  });

  r.get('/me/stubs', async (req, res) => {
    res.json({
      stubs: (await personal.stubs(req.userId!)).map((m) => ({
        movie: movieCard(m),
        watchedAt: m.watched_at.toISOString(),
        seat: m.seat,
        room: m.room_name,
        finished: m.finished,
      })),
    });
  });

  r.get('/me/year', async (req, res) => {
    const { year } = z.object({ year: z.coerce.number().int().min(2000).max(2100).default(new Date().getUTCFullYear()) }).parse(req.query);
    res.json(await personal.year(req.userId!, year));
  });

  r.get('/library/calendar', async (req, res) => {
    const items = await personal.calendar(req.userId!, day(), 60);
    res.json({ items: items.map((m) => ({ ...movieCard(m), releaseDate: m.release_date ? day(m.release_date) : null })) });
  });

  r.get('/library/tonight', async (req, res) => {
    const m = await personal.tonight(req.userId!, day());
    res.json({ movie: m ? { ...movieCard(m), summary: m.summary, runtimeMin: m.runtime_min } : null });
  });

  r.get('/people/:tmdbId', async (req, res) => {
    const id = z.coerce.number().int().positive().max(1e9).parse(req.params.tmdbId);
    if (!tmdb) throw new HttpError(404, 'People are not available');
    const cached = people.get(id);
    let body = cached && cached.at > Date.now() ? cached.body : null;
    if (!body) {
      const p = await tmdb.person(id).catch((err: Error) => {
        throw new HttpError(/404/.test(err.message) ? 404 : 502, /404/.test(err.message) ? 'Person not found' : 'TMDb is not answering');
      });
      await movies.upsertMany(p.films);
      const local = await movies.bySource('tmdb', p.films.map((f) => f.sourceId));
      body = {
        id: p.tmdbId,
        name: p.name,
        biography: p.biography,
        birthday: p.birthday,
        deathday: p.deathday,
        placeOfBirth: p.placeOfBirth,
        photoUrl: imageUrl(p.photoUrl),
        knownFor: p.knownFor,
        films: p.films.flatMap((f) => {
          const m = local.get(f.sourceId);
          return m ? [{ ...movieCard(m), role: f.role, releaseDate: f.releaseDate }] : [];
        }),
      };
      people.set(id, { at: Date.now() + PEOPLE_CACHE_MS, body });
      if (people.size > 500) people.delete(people.keys().next().value!);
    }
    res.json(body);
  });

  return r;
}
