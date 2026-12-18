import type pg from 'pg';
import { z } from 'zod';
import type { Tmdb, TmdbExtras } from './metadata/tmdb.js';
import type { MovieRow, MoviesRepo } from './repo.js';

/**
 * The long tail of a film page, fetched the first time someone opens it and kept for a week:
 * TMDb's money, companies, pictures, offers, reviews and related films; OMDb's IMDb, Rotten
 * Tomatoes and Metacritic scores and awards (when an OMDB_API_KEY is set); Wikipedia's summary.
 */
const FRESH_MS = 7 * 24 * 60 * 60_000;
const UA = 'Gloam/0.2 (film catalog; https://gloam-cinema.vercel.app)';

const omdbSchema = z.object({
  Response: z.string(),
  Rated: z.string().optional(),
  Awards: z.string().optional(),
  BoxOffice: z.string().optional(),
  Writer: z.string().optional(),
  imdbRating: z.string().optional(),
  imdbVotes: z.string().optional(),
  Metascore: z.string().optional(),
  Ratings: z.array(z.object({ Source: z.string(), Value: z.string() })).optional(),
});
const known = (v?: string) => (v && v !== 'N/A' ? v : null);

export interface Omdb {
  imdbRating: string | null;
  imdbVotes: string | null;
  rottenTomatoes: string | null;
  metacritic: string | null;
  awards: string | null;
  boxOffice: string | null;
  rated: string | null;
  writers: string | null;
}

export interface Wiki {
  lang: string;
  title: string;
  extract: string;
  url: string;
}

export interface ExtrasBody {
  tmdb: Omit<TmdbExtras, 'related'> & { related: { source: string; sourceId: string }[] };
  omdb: Omdb | null;
  wiki: Wiki[];
}

export class Extras {
  private inflight = new Map<string, Promise<ExtrasBody | null>>();

  constructor(
    private readonly db: pg.Pool,
    private readonly movies: MoviesRepo,
    private readonly tmdb: Tmdb | null,
    private readonly omdbKey: string | null,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  /** The cached extras, refreshed when older than a week. Never throws: a page without extras still works. */
  async get(m: MovieRow): Promise<ExtrasBody | null> {
    const { rows } = await this.db.query<{ body: ExtrasBody; fetched_at: Date }>('SELECT body, fetched_at FROM movie_extras WHERE movie_id = $1', [m.id]);
    const cached = rows[0];
    if (cached && cached.fetched_at.getTime() + FRESH_MS > Date.now()) return cached.body;
    if (!this.tmdb || !m.tmdb_id) return cached?.body ?? null;
    let job = this.inflight.get(m.id);
    if (!job) {
      job = this.fetch(m).finally(() => this.inflight.delete(m.id));
      this.inflight.set(m.id, job);
    }
    return (await job) ?? cached?.body ?? null;
  }

  private async fetch(m: MovieRow): Promise<ExtrasBody | null> {
    try {
      const t = await this.tmdb!.extras(m.tmdb_id!);
      await this.movies.upsertMany(t.related);
      const imdb = t.externalIds.imdb ?? m.imdb_id;
      const [omdb, wiki] = await Promise.all([
        imdb && this.omdbKey ? this.omdb(imdb).catch(() => null) : null,
        t.externalIds.wikidata ? this.wikipedia(t.externalIds.wikidata).catch(() => []) : [],
      ]);
      const body: ExtrasBody = {
        tmdb: { ...t, related: t.related.map((r) => ({ source: r.source, sourceId: r.sourceId })) },
        omdb,
        wiki,
      };
      await this.db.query(
        `INSERT INTO movie_extras (movie_id, body) VALUES ($1, $2)
         ON CONFLICT (movie_id) DO UPDATE SET body = EXCLUDED.body, fetched_at = now()`,
        [m.id, JSON.stringify(body)],
      );
      return body;
    } catch {
      return null;
    }
  }

  private async omdb(imdbId: string): Promise<Omdb | null> {
    if (!/^tt\d{5,10}$/.test(imdbId)) return null;
    const qs = new URLSearchParams({ i: imdbId, apikey: this.omdbKey!, tomatoes: 'true' });
    const res = await this.fetcher(`https://www.omdbapi.com/?${qs}`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const o = omdbSchema.parse(await res.json());
    if (o.Response !== 'True') return null;
    const rating = (src: string) => known(o.Ratings?.find((r) => r.Source === src)?.Value);
    return {
      imdbRating: known(o.imdbRating),
      imdbVotes: known(o.imdbVotes),
      rottenTomatoes: rating('Rotten Tomatoes'),
      metacritic: rating('Metacritic') ?? (known(o.Metascore) ? `${o.Metascore}/100` : null),
      awards: known(o.Awards),
      boxOffice: known(o.BoxOffice),
      rated: known(o.Rated),
      writers: known(o.Writer),
    };
  }

  /** The film's Wikipedia summary in English and French, found through its Wikidata entry. */
  private async wikipedia(wikidataId: string): Promise<Wiki[]> {
    if (!/^Q\d{1,12}$/.test(wikidataId)) return [];
    const qs = new URLSearchParams({ action: 'wbgetentities', ids: wikidataId, props: 'sitelinks', sitefilter: 'enwiki|frwiki', format: 'json' });
    const res = await this.fetcher(`https://www.wikidata.org/w/api.php?${qs}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    const links = z
      .object({ entities: z.record(z.string(), z.object({ sitelinks: z.record(z.string(), z.object({ title: z.string() })).optional() })) })
      .parse(await res.json()).entities[wikidataId]?.sitelinks;
    const out: Wiki[] = [];
    for (const lang of ['en', 'fr']) {
      const title = links?.[`${lang}wiki`]?.title;
      if (!title) continue;
      const page = await this.fetcher(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`, {
        headers: { 'User-Agent': UA },
        signal: AbortSignal.timeout(6000),
      });
      if (!page.ok) continue;
      const s = z.object({ extract: z.string().default(''), content_urls: z.object({ desktop: z.object({ page: z.string() }) }).optional() }).parse(await page.json());
      if (s.extract.length > 80) out.push({ lang, title, extract: s.extract.slice(0, 2400), url: s.content_urls?.desktop.page ?? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title)}` });
    }
    return out;
  }
}
