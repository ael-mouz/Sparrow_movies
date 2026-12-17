import type pg from 'pg';
import { imageUrl } from '../images/proxy.js';
import { isUuid } from '../users/repo.js';
import type { Enrichment } from './metadata/tmdb.js';
import type { SourceMovie } from './sources/types.js';

export interface MovieRow {
  id: string;
  source: string;
  source_id: string;
  title: string;
  year: number | null;
  rating: string | null; // numeric comes back as text
  runtime_min: number | null;
  summary: string | null;
  cover_url: string | null;
  genres: string[];
  cast_json: Partial<Enrichment['cast']>;
  torrent_url: string | null;
  popularity: string; // bigint
  imdb_id: string | null;
  language: string | null;
  enriched_at: Date | null;
}

export const SORTS = {
  name: 'lower(m.title)',
  year: 'm.year',
  rating: 'm.rating',
  popular: 'm.popularity',
} as const;

export interface LibraryQuery {
  q?: string;
  genre?: string;
  minRating?: number;
  yearFrom?: number;
  yearTo?: number;
  sort: keyof typeof SORTS;
  order: 'asc' | 'desc';
  limit: number;
  offset: number;
  userId: string;
}

export class MoviesRepo {
  constructor(private readonly db: pg.Pool) {}

  async upsertMany(movies: SourceMovie[]): Promise<void> {
    for (const m of movies) {
      await this.db.query(
        `INSERT INTO movies (source, source_id, title, year, summary, cover_url, genres, torrent_url, popularity)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (source, source_id) DO UPDATE SET
           popularity = EXCLUDED.popularity,
           torrent_url = EXCLUDED.torrent_url,
           updated_at = now()`,
        [m.source, m.sourceId, m.title.slice(0, 300), m.year, m.summary, m.coverUrl, m.genres, m.torrentUrl, m.popularity],
      );
    }
  }

  async byId(id: string): Promise<MovieRow | undefined> {
    if (!isUuid(id)) return undefined;
    const { rows } = await this.db.query<MovieRow>('SELECT * FROM movies WHERE id = $1', [id]);
    return rows[0];
  }

  /** Filtering, sorting and paging all happen in SQL with bound parameters. */
  async library(q: LibraryQuery) {
    const where: string[] = [];
    const args: unknown[] = [q.userId];
    const arg = (v: unknown) => {
      args.push(v);
      return `$${args.length}`;
    };
    if (q.q) where.push(`m.title ILIKE ${arg(`%${q.q.replace(/[\\%_]/g, '\\$&')}%`)}`);
    if (q.genre) where.push(`${arg(q.genre)} = ANY (m.genres)`);
    if (q.minRating !== undefined) where.push(`m.rating >= ${arg(q.minRating)}`);
    if (q.yearFrom !== undefined) where.push(`m.year >= ${arg(q.yearFrom)}`);
    if (q.yearTo !== undefined) where.push(`m.year <= ${arg(q.yearTo)}`);
    const order = `${SORTS[q.sort]} ${q.order === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, m.id`;
    const { rows } = await this.db.query<MovieRow & { watched: boolean }>(
      `SELECT m.*, (w.user_id IS NOT NULL) AS watched
       FROM movies m LEFT JOIN watched w ON w.movie_id = m.id AND w.user_id = $1
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY ${order}
       LIMIT ${arg(q.limit + 1)} OFFSET ${arg(q.offset)}`,
      args,
    );
    return { items: rows.slice(0, q.limit), hasMore: rows.length > q.limit };
  }

  async genres(): Promise<string[]> {
    const { rows } = await this.db.query<{ g: string }>(
      `SELECT g FROM movies, unnest(genres) g GROUP BY g ORDER BY count(*) DESC, g LIMIT 40`,
    );
    return rows.map((r) => r.g);
  }

  async isWatched(userId: string, movieId: string): Promise<boolean> {
    const { rowCount } = await this.db.query('SELECT 1 FROM watched WHERE user_id = $1 AND movie_id = $2', [userId, movieId]);
    return (rowCount ?? 0) > 0;
  }

  async markWatched(userId: string, movieId: string): Promise<void> {
    await this.db.query(
      'INSERT INTO watched (user_id, movie_id) VALUES ($1, $2) ON CONFLICT (user_id, movie_id) DO UPDATE SET watched_at = now()',
      [userId, movieId],
    );
  }

  async commentCount(movieId: string): Promise<number> {
    const { rows } = await this.db.query<{ n: string }>('SELECT count(*) AS n FROM comments WHERE movie_id = $1', [movieId]);
    return Number(rows[0]?.n ?? 0);
  }

  async needingEnrichment(limit: number): Promise<MovieRow[]> {
    const { rows } = await this.db.query<MovieRow>(
      'SELECT * FROM movies WHERE enriched_at IS NULL ORDER BY popularity DESC LIMIT $1',
      [limit],
    );
    return rows;
  }

  async applyEnrichment(id: string, e: Enrichment | null): Promise<void> {
    if (!e) {
      await this.db.query('UPDATE movies SET enriched_at = now() WHERE id = $1', [id]);
      return;
    }
    await this.db.query(
      `UPDATE movies SET
         tmdb_id = $2, imdb_id = $3, summary = COALESCE($4, summary), runtime_min = $5, rating = $6,
         cover_url = COALESCE($7, cover_url), language = $8,
         genres = CASE WHEN cardinality($9::text[]) > 0 THEN $9::text[] ELSE genres END,
         cast_json = $10, enriched_at = now(), updated_at = now()
       WHERE id = $1`,
      [id, e.tmdbId, e.imdbId, e.summary, e.runtimeMin, e.rating, e.coverUrl, e.language, e.genres, JSON.stringify(e.cast)],
    );
  }
}

export function movieCard(m: MovieRow & { watched?: boolean }) {
  return {
    id: m.id,
    title: m.title,
    year: m.year,
    rating: m.rating === null ? null : Number(m.rating),
    coverUrl: imageUrl(m.cover_url),
    genres: m.genres,
    watched: Boolean(m.watched),
  };
}
