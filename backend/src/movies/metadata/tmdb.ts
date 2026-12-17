import { z } from 'zod';

/**
 * TMDb (free API key): rating, runtime, summary, genres, poster and credits.
 * Docs: https://developer.themoviedb.org/reference/search-movie
 */
const BASE = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p';

const searchSchema = z.object({
  results: z.array(z.object({ id: z.number(), title: z.string(), release_date: z.string().optional() })),
});

const detailsSchema = z.object({
  id: z.number(),
  imdb_id: z.string().nullish(),
  overview: z.string().nullish(),
  runtime: z.number().nullish(),
  vote_average: z.number().nullish(),
  vote_count: z.number().nullish(),
  poster_path: z.string().nullish(),
  original_language: z.string().nullish(),
  genres: z.array(z.object({ name: z.string() })).default([]),
  credits: z
    .object({
      cast: z.array(z.object({ name: z.string(), character: z.string().nullish(), profile_path: z.string().nullish() })).default([]),
      crew: z.array(z.object({ name: z.string(), job: z.string() })).default([]),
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
  language: string | null;
  genres: string[];
  cast: {
    directors: string[];
    producers: string[];
    actors: { name: string; character: string | null; photoUrl: string | null }[];
  };
}

export class Tmdb {
  constructor(private readonly apiKey: string) {}

  private async get(path: string, params: Record<string, string>) {
    const qs = new URLSearchParams({ api_key: this.apiKey, ...params });
    const res = await fetch(`${BASE}${path}?${qs}`, { signal: AbortSignal.timeout(8000) });
    if (res.status === 429) throw new Error('TMDb rate limit');
    if (!res.ok) throw new Error(`TMDb answered ${res.status}`);
    return res.json() as Promise<unknown>;
  }

  async find(title: string, year: number | null): Promise<Enrichment | null> {
    const search = searchSchema.parse(
      await this.get('/search/movie', { query: title, include_adult: 'false', ...(year ? { year: String(year) } : {}) }),
    );
    const hit = search.results[0];
    if (!hit) return null;
    const d = detailsSchema.parse(await this.get(`/movie/${hit.id}`, { append_to_response: 'credits' }));
    const crew = d.credits?.crew ?? [];
    return {
      tmdbId: d.id,
      imdbId: d.imdb_id ?? null,
      summary: d.overview || null,
      runtimeMin: d.runtime || null,
      rating: d.vote_count ? Math.round((d.vote_average ?? 0) * 10) / 10 : null,
      coverUrl: d.poster_path ? `${IMG}/w500${d.poster_path}` : null,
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
