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
      cast: z.array(z.object({ id: z.number(), name: z.string(), character: z.string().nullish(), profile_path: z.string().nullish() })).default([]),
      crew: z.array(z.object({ id: z.number(), name: z.string(), job: z.string() })).default([]),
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
    /** TMDb person ids of the directors, in the same order */
    directorIds?: number[];
    producers: string[];
    actors: { name: string; character: string | null; photoUrl: string | null; personId?: number }[];
  };
}

const personSchema = z.object({
  id: z.number(),
  name: z.string(),
  biography: z.string().nullish(),
  birthday: z.string().nullish(),
  deathday: z.string().nullish(),
  place_of_birth: z.string().nullish(),
  profile_path: z.string().nullish(),
  known_for_department: z.string().nullish(),
  movie_credits: z
    .object({
      cast: z.array(z.unknown()).default([]),
      crew: z.array(z.unknown()).default([]),
    })
    .optional(),
});
const creditItem = listItem.extend({ character: z.string().nullish(), job: z.string().nullish(), vote_count: z.number().default(0) });

export interface Person {
  tmdbId: number;
  name: string;
  biography: string | null;
  birthday: string | null;
  deathday: string | null;
  placeOfBirth: string | null;
  photoUrl: string | null;
  knownFor: string | null;
  /** films they acted in or directed, newest first */
  films: (SourceMovie & { role: string | null })[];
}

function toSource(m: z.infer<typeof listItem>, names: Map<number, string>): SourceMovie {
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
      .map((m) => toSource(m, names));
  }

  /** A person with the films they acted in or directed (each also a catalog entry). */
  async person(id: number): Promise<Person> {
    const [body, names] = await Promise.all([this.get(`/person/${id}`, { append_to_response: 'movie_credits' }), this.genres()]);
    const p = personSchema.parse(body);
    const seen = new Set<number>();
    const credits = [
      ...(p.movie_credits?.crew ?? []).map((c) => creditItem.safeParse(c)).flatMap((r) => (r.success && r.data.job === 'Director' ? [{ ...r.data, role: 'Director' }] : [])),
      ...(p.movie_credits?.cast ?? []).map((c) => creditItem.safeParse(c)).flatMap((r) => (r.success ? [{ ...r.data, role: r.data.character || null }] : [])),
    ].filter((c) => !c.adult && c.vote_count + c.popularity > 2 && !seen.has(c.id) && seen.add(c.id));
    const films = credits
      .map((c) => ({ ...toSource(c, names), role: c.role }))
      .sort((a, b) => (b.releaseDate ?? '0').localeCompare(a.releaseDate ?? '0'))
      .slice(0, 60);
    return {
      tmdbId: p.id,
      name: p.name,
      biography: p.biography || null,
      birthday: isoDate(p.birthday),
      deathday: isoDate(p.deathday),
      placeOfBirth: p.place_of_birth ?? null,
      photoUrl: p.profile_path ? `${IMG}/w500${p.profile_path}` : null,
      knownFor: p.known_for_department ?? null,
      films,
    };
  }

  list(list: TmdbList, page: number) {
    return this.movies(`/movie/${TMDB_LISTS[list]}`, { page: String(page) });
  }

  search(term: string, page: number) {
    return this.movies('/search/movie', { query: term, page: String(page) });
  }

  /** Everything else TMDb knows about a film: money, companies, keywords, pictures, offers, reviews, related films. */
  async extras(id: number): Promise<TmdbExtras> {
    const [body, names] = await Promise.all([
      this.get(`/movie/${id}`, {
        append_to_response: 'release_dates,keywords,images,videos,recommendations,similar,reviews,external_ids,watch/providers',
        include_image_language: 'null,en',
      }),
      this.genres(),
    ]);
    const d = extrasSchema.parse(body);
    const pick = <T>(byRegion: (r: string) => T | null | undefined) => {
      for (const r of REGIONS) {
        const v = byRegion(r);
        if (v) return { region: r, value: v };
      }
      return null;
    };
    const cert = pick((r) => d.release_dates?.results.find((x) => x.iso_3166_1 === r)?.release_dates.find((x) => x.certification)?.certification);
    const offers = pick((r) => d['watch/providers']?.results[r]);
    const out = (list?: Provider[]) => (list ?? []).slice(0, 8).map((p) => ({ name: p.provider_name, logoUrl: p.logo_path ? `${IMG}/w92${p.logo_path}` : null }));
    const related = [...(d.recommendations?.results ?? []), ...(d.similar?.results ?? [])]
      .map((r) => listItem.safeParse(r))
      .flatMap((p) => (p.success && !p.data.adult && p.data.poster_path ? [toSource(p.data, names)] : []));
    const seen = new Set<string>();
    const videos = (d.videos?.results ?? []).filter((v) => v.site === 'YouTube' && YOUTUBE_KEY.test(v.key));
    return {
      tagline: d.tagline || null,
      status: d.status ?? null,
      originalTitle: d.original_title && d.original_title !== d.title ? d.original_title : null,
      budget: d.budget || null,
      revenue: d.revenue || null,
      homepage: d.homepage && /^https:\/\//.test(d.homepage) ? d.homepage : null,
      votes: d.vote_count ?? null,
      companies: d.production_companies.slice(0, 6).map((c) => ({ name: c.name, logoUrl: c.logo_path ? `${IMG}/w185${c.logo_path}` : null })),
      countries: d.production_countries.map((c) => c.iso_3166_1),
      languages: d.spoken_languages.map((l) => l.english_name || l.name || '').filter(Boolean),
      collection: d.belongs_to_collection ? { name: d.belongs_to_collection.name, posterUrl: d.belongs_to_collection.poster_path ? `${IMG}/w500${d.belongs_to_collection.poster_path}` : null } : null,
      certification: cert ? `${cert.value}` : null,
      keywords: (d.keywords?.keywords ?? []).slice(0, 14).map((k) => k.name),
      gallery: (d.images?.backdrops ?? [])
        .sort((a, b) => b.vote_count - a.vote_count)
        .slice(0, 10)
        .map((b) => `${IMG}/w1280${b.file_path}`),
      videos: videos.slice(0, 8).map((v) => ({ key: v.key, name: v.name, type: v.type })),
      providers: offers
        ? { region: offers.region, link: offers.value.link ?? null, stream: out(offers.value.flatrate), free: out([...(offers.value.free ?? []), ...(offers.value.ads ?? [])]), rent: out(offers.value.rent), buy: out(offers.value.buy) }
        : null,
      externalIds: {
        imdb: d.external_ids?.imdb_id ?? null,
        wikidata: d.external_ids?.wikidata_id ?? null,
        facebook: d.external_ids?.facebook_id ?? null,
        instagram: d.external_ids?.instagram_id ?? null,
        twitter: d.external_ids?.twitter_id ?? null,
      },
      reviews: (d.reviews?.results ?? []).slice(0, 3).map((r) => ({
        author: r.author,
        rating: r.author_details?.rating ?? null,
        excerpt: r.content.replace(/\s+/g, ' ').trim().slice(0, 600),
        url: r.url && /^https:\/\//.test(r.url) ? r.url : null,
      })),
      related: related.filter((m) => !seen.has(m.sourceId) && seen.add(m.sourceId)).slice(0, 18),
    };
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
        directorIds: crew.filter((c) => c.job === 'Director').map((c) => c.id).slice(0, 3),
        producers: crew.filter((c) => c.job === 'Producer').map((c) => c.name).slice(0, 5),
        actors: (d.credits?.cast ?? []).slice(0, 12).map((c) => ({
          name: c.name,
          personId: c.id,
          character: c.character ?? null,
          photoUrl: c.profile_path ? `${IMG}/w185${c.profile_path}` : null,
        })),
      },
    };
  }
}

const named = z.object({ name: z.string() });
const extrasSchema = z.object({
  id: z.number(),
  title: z.string().nullish(),
  original_title: z.string().nullish(),
  original_language: z.string().nullish(),
  tagline: z.string().nullish(),
  status: z.string().nullish(),
  budget: z.number().nullish(),
  revenue: z.number().nullish(),
  homepage: z.string().nullish(),
  vote_average: z.number().nullish(),
  vote_count: z.number().nullish(),
  production_companies: z.array(named.extend({ logo_path: z.string().nullish() })).default([]),
  production_countries: z.array(named.extend({ iso_3166_1: z.string() })).default([]),
  spoken_languages: z.array(z.object({ english_name: z.string().nullish(), name: z.string().nullish() })).default([]),
  belongs_to_collection: z.object({ id: z.number(), name: z.string(), poster_path: z.string().nullish(), backdrop_path: z.string().nullish() }).nullish(),
  keywords: z.object({ keywords: z.array(named).default([]) }).optional(),
  release_dates: z
    .object({
      results: z.array(z.object({ iso_3166_1: z.string(), release_dates: z.array(z.object({ certification: z.string().nullish(), type: z.number().nullish() })).default([]) })).default([]),
    })
    .optional(),
  images: z.object({ backdrops: z.array(z.object({ file_path: z.string(), vote_count: z.number().default(0), iso_639_1: z.string().nullish() })).default([]) }).optional(),
  videos: z.object({ results: z.array(z.object({ key: z.string(), site: z.string(), type: z.string(), name: z.string() })).default([]) }).optional(),
  recommendations: z.object({ results: z.array(z.unknown()).default([]) }).optional(),
  similar: z.object({ results: z.array(z.unknown()).default([]) }).optional(),
  reviews: z
    .object({
      results: z
        .array(z.object({ author: z.string(), content: z.string(), url: z.string().nullish(), author_details: z.object({ rating: z.number().nullish() }).optional() }))
        .default([]),
    })
    .optional(),
  external_ids: z
    .object({ imdb_id: z.string().nullish(), wikidata_id: z.string().nullish(), facebook_id: z.string().nullish(), instagram_id: z.string().nullish(), twitter_id: z.string().nullish() })
    .optional(),
  'watch/providers': z
    .object({
      results: z.record(
        z.string(),
        z.object({
          link: z.string().nullish(),
          flatrate: z.array(z.object({ provider_name: z.string(), logo_path: z.string().nullish() })).optional(),
          free: z.array(z.object({ provider_name: z.string(), logo_path: z.string().nullish() })).optional(),
          ads: z.array(z.object({ provider_name: z.string(), logo_path: z.string().nullish() })).optional(),
          rent: z.array(z.object({ provider_name: z.string(), logo_path: z.string().nullish() })).optional(),
          buy: z.array(z.object({ provider_name: z.string(), logo_path: z.string().nullish() })).optional(),
        }),
      ),
    })
    .optional(),
});
type Provider = { provider_name: string; logo_path?: string | null };

export interface TmdbExtras {
  tagline: string | null;
  status: string | null;
  originalTitle: string | null;
  budget: number | null;
  revenue: number | null;
  homepage: string | null;
  votes: number | null;
  companies: { name: string; logoUrl: string | null }[];
  countries: string[];
  languages: string[];
  collection: { name: string; posterUrl: string | null } | null;
  certification: string | null;
  keywords: string[];
  gallery: string[];
  videos: { key: string; name: string; type: string }[];
  providers: { region: string; link: string | null; stream: ProviderOut[]; free: ProviderOut[]; rent: ProviderOut[]; buy: ProviderOut[] } | null;
  externalIds: { imdb: string | null; wikidata: string | null; facebook: string | null; instagram: string | null; twitter: string | null };
  reviews: { author: string; rating: number | null; excerpt: string; url: string | null }[];
  related: SourceMovie[];
}
type ProviderOut = { name: string; logoUrl: string | null };

/** The country lists we try for certificates and streaming offers, in order. */
const REGIONS = ['MA', 'FR', 'US', 'GB'];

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
