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
  backdrop_url: string | null;
  trailer_key: string | null;
  release_date: Date | null;
  tmdb_id: number | null;
  genres: string[];
  cast_json: Partial<Enrichment['cast']>;
  torrent_url: string | null;
  popularity: string; // bigint
  imdb_id: string | null;
  language: string | null;
  enriched_at: Date | null;
  hidden?: boolean;
  license_url?: string | null;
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
  /** only films that play in full */
  playable?: boolean;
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
        `INSERT INTO movies (source, source_id, title, year, summary, cover_url, genres, torrent_url, popularity, tmdb_id, release_date, license_url, hidden)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (source, source_id) DO UPDATE SET
           popularity = EXCLUDED.popularity,
           title = CASE WHEN movies.tmdb_id IS NULL THEN EXCLUDED.title ELSE movies.title END,
           license_url = EXCLUDED.license_url,
           hidden = EXCLUDED.hidden,
           torrent_url = EXCLUDED.torrent_url,
           release_date = COALESCE(EXCLUDED.release_date, movies.release_date),
           updated_at = now()`,
        [m.source, m.sourceId, m.title.slice(0, 300), m.year, m.summary, m.coverUrl, m.genres, m.torrentUrl, m.popularity, m.tmdbId ?? null, m.releaseDate ?? null, m.licenseUrl ?? null, m.hidden ?? false],
      );
    }
  }

  /** Replaces one of TMDb's lists with these films, in this order. */
  async setList(list: string, movies: { source: string; sourceId: string }[]): Promise<void> {
    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM movie_lists WHERE list = $1', [list]);
      await client.query(
        `INSERT INTO movie_lists (list, movie_id, rank)
         SELECT $1, m.id, x.rank FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS x(source, source_id, rank)
         JOIN movies m ON m.source = x.source AND m.source_id = x.source_id
         ON CONFLICT DO NOTHING`,
        [list, movies.map((m) => m.source), movies.map((m) => m.sourceId)],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /** The browse page's rows: TMDb's lists, and the newest films that play in full. */
  async rows(userId: string, limit: number) {
    const { rows } = await this.db.query<MovieRow & { watched: boolean; row: string }>(
      `(SELECT m.*, (w.user_id IS NOT NULL) AS watched, l.list AS row, l.rank AS pos
          FROM movie_lists l JOIN movies m ON m.id = l.movie_id
          LEFT JOIN watched w ON w.movie_id = m.id AND w.user_id = $1
         WHERE l.rank <= $2)
       UNION ALL
       (SELECT * FROM (
          SELECT m.*, (w.user_id IS NOT NULL) AS watched, 'free' AS row,
                 row_number() OVER (ORDER BY m.year DESC NULLS LAST, m.popularity DESC) AS pos
            FROM movies m LEFT JOIN watched w ON w.movie_id = m.id AND w.user_id = $1
           WHERE m.torrent_url IS NOT NULL AND NOT m.hidden) f
         WHERE f.pos <= $2)
       ORDER BY row, pos`,
      [userId, limit],
    );
    const byRow = new Map<string, typeof rows>();
    for (const r of rows) byRow.set(r.row, [...(byRow.get(r.row) ?? []), r]);
    return byRow;
  }

  /** Catalog entries of one source, by their ids there. */
  async bySource(source: string, ids: string[]): Promise<Map<string, MovieRow>> {
    const { rows } = await this.db.query<MovieRow>('SELECT * FROM movies WHERE source = $1 AND source_id = ANY ($2::text[])', [source, ids]);
    return new Map(rows.map((r) => [r.source_id, r]));
  }

  async byId(id: string): Promise<MovieRow | undefined> {
    if (!isUuid(id)) return undefined;
    const { rows } = await this.db.query<MovieRow>('SELECT * FROM movies WHERE id = $1 AND NOT hidden', [id]);
    return rows[0];
  }

  /** Filtering, sorting and paging all happen in SQL with bound parameters. */
  async library(q: LibraryQuery): Promise<{ items: (MovieRow & { watched: boolean })[]; hasMore: boolean; fuzzy?: boolean }> {
    const exact = await this.query(q, false);
    // nothing has those exact words: fall back to close spellings ("godfahter" finds "The Godfather")
    if (q.q && exact.items.length === 0 && q.offset === 0) return { ...(await this.query(q, true)), fuzzy: true };
    return exact;
  }

  private async query(q: LibraryQuery, fuzzy: boolean) {
    const where: string[] = ['NOT m.hidden'];
    const args: unknown[] = [q.userId];
    const arg = (v: unknown) => {
      args.push(v);
      return `$${args.length}`;
    };
    if (q.q) {
      // the title or a cast member's name contains the words, or is close to them (typos)
      const term = q.q.toLowerCase().trim();
      where.push(fuzzy ? `word_similarity(${arg(term)}, m.search_text) > 0.4` : `m.search_text LIKE ${arg(`%${term.replace(/[\\%_]/g, '\\$&')}%`)}`);
    }
    if (q.genre) where.push(`${arg(q.genre)} = ANY (m.genres)`);
    if (q.minRating !== undefined) where.push(`m.rating >= ${arg(q.minRating)}`);
    if (q.yearFrom !== undefined) where.push(`m.year >= ${arg(q.yearFrom)}`);
    if (q.yearTo !== undefined) where.push(`m.year <= ${arg(q.yearTo)}`);
    if (q.playable) where.push('m.torrent_url IS NOT NULL');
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

  /** Instant suggestions while typing: local catalog only, best match first. */
  async suggest(term: string, limit: number): Promise<MovieRow[]> {
    const t = term.toLowerCase().trim();
    if (!t) return [];
    const { rows } = await this.db.query<MovieRow>(
      `SELECT m.* FROM movies m
        WHERE NOT m.hidden AND (m.search_text LIKE $1 OR $2 <% m.search_text)
        ORDER BY (lower(m.title) LIKE $3) DESC,
                 greatest(similarity(lower(m.title), $2), word_similarity($2, m.search_text)) DESC,
                 m.popularity DESC
        LIMIT $4`,
      [`%${t.replace(/[\\%_]/g, '\\$&')}%`, t, `${t.replace(/[\\%_]/g, '\\$&')}%`, limit],
    );
    return rows;
  }

  async genres(): Promise<string[]> {
    const { rows } = await this.db.query<{ g: string }>(
      `SELECT g FROM movies, unnest(genres) g WHERE NOT hidden GROUP BY g ORDER BY count(*) DESC, g LIMIT 40`,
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
      'SELECT * FROM movies WHERE enriched_at IS NULL AND NOT hidden ORDER BY popularity DESC LIMIT $1',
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
         cast_json = $10, backdrop_url = COALESCE($11, backdrop_url), trailer_key = $12,
         release_date = COALESCE($13::date, release_date), enriched_at = now(), updated_at = now()
       WHERE id = $1`,
      [id, e.tmdbId, e.imdbId, e.summary, e.runtimeMin, e.rating, e.coverUrl, e.language, e.genres, JSON.stringify(e.cast), e.backdropUrl, e.trailerKey, e.releaseDate],
    );
  }
}

export function movieCard(m: MovieRow & { watched?: boolean }) {
  return {
    id: m.id,
    title: m.title,
    year: m.year,
    rating: m.rating === null ? null : Number(m.rating),
    coverUrl: imageUrl(m.cover_url, 342),
    backdropUrl: imageUrl(m.backdrop_url, 1280),
    playable: m.torrent_url !== null,
    hasTrailer: m.trailer_key !== null,
    trailerKey: m.trailer_key,
    genres: m.genres,
    watched: Boolean(m.watched),
  };
}
