import { z } from 'zod';
import type { MovieSource, SourceMovie } from '../sources/types.js';

/**
 * TMDb (free API key): rating, runtime, summary, genres, poster, backdrop, trailer and credits,
 * and its own lists of films in cinemas, coming soon and popular.
 * Docs: https://developer.themoviedb.org/reference
 */
const BASE = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p';

const listItem = z.object({
  id: z.number(),
  title: z.string(),
  release_date: z.string().optional(),
  overview: z.string().nullish(),
  poster_path: z.string().nullish(),
  backdrop_path: z.string().nullish(),
  genre_ids: z.array(z.number()).default([]),
  popularity: z.number().default(0),
  adult: z.boolean().optional(),
});
const listSchema = z.object({ results: z.array(z.unknown()) });
const genresSchema = z.object({ genres: z.array(z.object({ id: z.number(), name: z.string() })) });

const detailsSchema = z.object({
  id: z.number(),
  imdb_id: z.string().nullish(),
  overview: z.string().nullish(),
  runtime: z.number().nullish(),
  vote_average: z.number().nullish(),
  vote_count: z.number().nullish(),
  poster_path: z.string().nullish(),
  backdrop_path: z.string().nullish(),
  release_date: z.string().nullish(),
  original_language: z.string().nullish(),
  genres: z.array(z.object({ name: z.string() })).default([]),
  credits: z
    .object({
      cast: z.array(z.object({ name: z.string(), character: z.string().nullish(), profile_path: z.string().nullish() })).default([]),
      crew: z.array(z.object({ name: z.string(), job: z.string() })).default([]),
    })
    .optional(),
  videos: z
    .object({
      results: z.array(z.object({ key: z.string(), site: z.string(), type: z.string(), official: z.boolean().optional() })).default([]),
    })
    .optional(),
});

export interface Enrichment {
  tmdbId: number;
  imdbId: string | null;
  summary: string | null;
  runtimeMin: number | null;
  rating: number | null;
  coverUrl: string | null;
  backdropUrl: string | null;
  trailerKey: string | null;
  releaseDate: string | null;
  language: string | null;
  genres: string[];
  cast: {
    directors: string[];
    producers: string[];
    actors: { name: string; character: string | null; photoUrl: string | null }[];
  };
}

/** TMDb's own lists, as shown on the browse page */
export const TMDB_LISTS = { now_playing: 'now_playing', upcoming: 'upcoming', popular: 'popular' } as const;
export type TmdbList = keyof typeof TMDB_LISTS;

const YOUTUBE_KEY = /^[A-Za-z0-9_-]{6,20}$/;
const isoDate = (s: string | null | undefined) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);

export class Tmdb {
  private genreNames: Promise<Map<number, string>> | null = null;

  constructor(private readonly apiKey: string) {}

  private async get(path: string, params: Record<string, string> = {}) {
    const qs = new URLSearchParams({ api_key: this.apiKey, ...params });
    const res = await fetch(`${BASE}${path}?${qs}`, { signal: AbortSignal.timeout(8000) });
    if (res.status === 429) throw new Error('TMDb rate limit');
    if (!res.ok) throw new Error(`TMDb answered ${res.status}`);
    return res.json() as Promise<unknown>;
  }

  private genres(): Promise<Map<number, string>> {
    this.genreNames ??= this.get('/genre/movie/list')
      .then((b) => new Map(genresSchema.parse(b).genres.map((g) => [g.id, g.name])))
      .catch((err: unknown) => {
        this.genreNames = null;
        throw err;
      });
    return this.genreNames;
  }

  /** A page of search results or of one of TMDb's lists, as catalog entries (trailer only). */
  private async movies(path: string, params: Record<string, string>): Promise<SourceMovie[]> {
    const [body, names] = await Promise.all([this.get(path, { include_adult: 'false', ...params }), this.genres()]);
    return listSchema
      .parse(body)
      .results.map((r) => listItem.safeParse(r))
      .flatMap((p) => (p.success && !p.data.adult ? [p.data] : []))
      .map((m) => {
        const releaseDate = isoDate(m.release_date);
        return {
          source: 'tmdb',
          sourceId: String(m.id),
          tmdbId: m.id,
          title: m.title,
          year: releaseDate ? Number(releaseDate.slice(0, 4)) : null,
          releaseDate,
          summary: m.overview || null,
          coverUrl: m.poster_path ? `${IMG}/w500${m.poster_path}` : null,
          genres: m.genre_ids.flatMap((id) => names.get(id) ?? []).slice(0, 5),
          torrentUrl: null,
          popularity: Math.round(m.popularity * 100),
        };
      });
  }

  list(list: TmdbList, page: number) {
    return this.movies(`/movie/${TMDB_LISTS[list]}`, { page: String(page) });
  }

  search(term: string, page: number) {
    return this.movies('/search/movie', { query: term, page: String(page) });
  }

  /** Matches a film by title and year, or uses the TMDb id it already has. */
  async find(title: string, year: number | null, tmdbId?: number | null): Promise<Enrichment | null> {
    let id = tmdbId ?? null;
    if (!id) {
      const search = listSchema.parse(await this.get('/search/movie', { query: title, include_adult: 'false', ...(year ? { year: String(year) } : {}) }));
      const hit = listItem.safeParse(search.results[0]);
      if (!hit.success) return null;
      id = hit.data.id;
    }
    const d = detailsSchema.parse(await this.get(`/movie/${id}`, { append_to_response: 'credits,videos' }));
    const crew = d.credits?.crew ?? [];
    const videos = (d.videos?.results ?? []).filter((v) => v.site === 'YouTube' && YOUTUBE_KEY.test(v.key));
    const trailer = videos.find((v) => v.type === 'Trailer' && v.official) ?? videos.find((v) => v.type === 'Trailer') ?? videos.find((v) => v.type === 'Teaser');
    return {
      tmdbId: d.id,
      imdbId: d.imdb_id ?? null,
      summary: d.overview || null,
      runtimeMin: d.runtime || null,
      rating: d.vote_count ? Math.round((d.vote_average ?? 0) * 10) / 10 : null,
      coverUrl: d.poster_path ? `${IMG}/w500${d.poster_path}` : null,
      backdropUrl: d.backdrop_path ? `${IMG}/w1280${d.backdrop_path}` : null,
      trailerKey: trailer?.key ?? null,
      releaseDate: isoDate(d.release_date),
      language: d.original_language ?? null,
      genres: d.genres.map((g) => g.name),
      cast: {
        directors: crew.filter((c) => c.job === 'Director').map((c) => c.name).slice(0, 3),
        producers: crew.filter((c) => c.job === 'Producer').map((c) => c.name).slice(0, 5),
        actors: (d.credits?.cast ?? []).slice(0, 12).map((c) => ({
          name: c.name,
          character: c.character ?? null,
          photoUrl: c.profile_path ? `${IMG}/w185${c.profile_path}` : null,
        })),
      },
    };
  }
}

/** TMDb as a catalog source: every film it knows, with its trailer but nothing to stream. */
export class TmdbSource implements MovieSource {
  readonly name = 'tmdb';
  constructor(private readonly tmdb: Tmdb) {}
  popular(page: number) {
    return this.tmdb.list('popular', page);
  }
  search(term: string, page: number) {
    return this.tmdb.search(term, page);
  }
}
