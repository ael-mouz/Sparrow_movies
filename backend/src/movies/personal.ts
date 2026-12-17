import type pg from 'pg';
import type { MovieRow } from './repo.js';

type Card = MovieRow & { watched: boolean };

/** Everything that belongs to one viewer: progress, watchlist, ratings, stubs and their year. */
export class PersonalRepo {
  constructor(private readonly db: pg.Pool) {}

  async state(userId: string, movieId: string) {
    const { rows } = await this.db.query<{
      in_watchlist: boolean;
      remind: boolean | null;
      stars: number | null;
      position_s: number | null;
      duration_s: number | null;
      finished: boolean | null;
      avg: string | null;
      count: string;
    }>(
      `SELECT (wl.user_id IS NOT NULL) AS in_watchlist, wl.remind, r.stars,
              w.position_s, w.duration_s, w.finished,
              (SELECT avg(stars) FROM ratings WHERE movie_id = $2) AS avg,
              (SELECT count(*) FROM ratings WHERE movie_id = $2) AS count
         FROM (SELECT 1) one
         LEFT JOIN watchlist wl ON wl.user_id = $1 AND wl.movie_id = $2
         LEFT JOIN ratings r ON r.user_id = $1 AND r.movie_id = $2
         LEFT JOIN watched w ON w.user_id = $1 AND w.movie_id = $2`,
      [userId, movieId],
    );
    const s = rows[0]!;
    return {
      inWatchlist: s.in_watchlist,
      remind: Boolean(s.remind),
      myRating: s.stars,
      progress: s.position_s && s.duration_s && !s.finished ? { position: s.position_s, duration: s.duration_s } : null,
      community: { average: s.avg === null ? null : Math.round(Number(s.avg) * 10) / 10, count: Number(s.count) },
    };
  }

  async setWatchlist(userId: string, movieId: string, on: boolean, remind = false) {
    if (!on) {
      await this.db.query('DELETE FROM watchlist WHERE user_id = $1 AND movie_id = $2', [userId, movieId]);
      return;
    }
    await this.db.query(
      `INSERT INTO watchlist (user_id, movie_id, remind) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, movie_id) DO UPDATE SET remind = EXCLUDED.remind`,
      [userId, movieId, remind],
    );
  }

  async watchlist(userId: string): Promise<(Card & { remind: boolean })[]> {
    const { rows } = await this.db.query<Card & { remind: boolean }>(
      `SELECT m.*, wl.remind, (w.user_id IS NOT NULL) AS watched
         FROM watchlist wl JOIN movies m ON m.id = wl.movie_id
         LEFT JOIN watched w ON w.user_id = wl.user_id AND w.movie_id = m.id
        WHERE wl.user_id = $1 ORDER BY wl.added_at DESC LIMIT 200`,
      [userId],
    );
    return rows;
  }

  async rate(userId: string, movieId: string, stars: number | null) {
    if (stars === null) {
      await this.db.query('DELETE FROM ratings WHERE user_id = $1 AND movie_id = $2', [userId, movieId]);
      return;
    }
    await this.db.query(
      `INSERT INTO ratings (user_id, movie_id, stars) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, movie_id) DO UPDATE SET stars = EXCLUDED.stars, rated_at = now()`,
      [userId, movieId, stars],
    );
  }

  /** Where the viewer stopped; a film counts as finished past 92% of its length. */
  async saveProgress(userId: string, movieId: string, p: { position: number; duration: number; seat?: string | null; roomId?: string | null }) {
    const finished = p.duration > 0 && p.position / p.duration > 0.92;
    await this.db.query(
      `INSERT INTO watched (user_id, movie_id, position_s, duration_s, finished, seat, room_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id, movie_id) DO UPDATE SET
         position_s = EXCLUDED.position_s, duration_s = EXCLUDED.duration_s,
         finished = watched.finished OR EXCLUDED.finished,
         seat = COALESCE(EXCLUDED.seat, watched.seat), room_id = COALESCE(EXCLUDED.room_id, watched.room_id),
         watched_at = now()`,
      [userId, movieId, Math.round(p.position), Math.round(p.duration), finished, p.seat ?? null, p.roomId ?? null],
    );
  }

  async continueWatching(userId: string): Promise<(Card & { position_s: number; duration_s: number })[]> {
    const { rows } = await this.db.query<Card & { position_s: number; duration_s: number }>(
      `SELECT m.*, true AS watched, w.position_s, w.duration_s
         FROM watched w JOIN movies m ON m.id = w.movie_id
        WHERE w.user_id = $1 AND NOT w.finished AND w.position_s > 60 AND w.duration_s > 0
        ORDER BY w.watched_at DESC LIMIT 12`,
      [userId],
    );
    return rows;
  }

  /** One ticket stub per film watched, newest first. */
  async stubs(userId: string) {
    const { rows } = await this.db.query<Card & { watched_at: Date; seat: string | null; room_name: string | null; finished: boolean }>(
      `SELECT m.*, true AS watched, w.watched_at, w.seat, w.finished, ro.name AS room_name
         FROM watched w JOIN movies m ON m.id = w.movie_id
         LEFT JOIN rooms ro ON ro.id = w.room_id
        WHERE w.user_id = $1 ORDER BY w.watched_at DESC LIMIT 100`,
      [userId],
    );
    return rows;
  }

  async year(userId: string, year: number) {
    const range = [`${year}-01-01`, `${year + 1}-01-01`];
    const [totals, genres, months, seats, rated] = await Promise.all([
      this.db.query<{ films: string; seconds: string; together: string }>(
        `SELECT count(*) AS films, COALESCE(sum(LEAST(position_s, COALESCE(duration_s, position_s))), 0) AS seconds,
                count(room_id) AS together
           FROM watched WHERE user_id = $1 AND watched_at >= $2 AND watched_at < $3`,
        [userId, ...range],
      ),
      this.db.query<{ genre: string; n: string }>(
        `SELECT g AS genre, count(*) AS n FROM watched w JOIN movies m ON m.id = w.movie_id, unnest(m.genres) g
          WHERE w.user_id = $1 AND w.watched_at >= $2 AND w.watched_at < $3
          GROUP BY g ORDER BY n DESC, g LIMIT 5`,
        [userId, ...range],
      ),
      this.db.query<{ month: number; n: string }>(
        `SELECT extract(month FROM watched_at)::int AS month, count(*) AS n FROM watched
          WHERE user_id = $1 AND watched_at >= $2 AND watched_at < $3 GROUP BY 1`,
        [userId, ...range],
      ),
      this.db.query<{ seat: string }>(
        `SELECT seat FROM watched WHERE user_id = $1 AND seat IS NOT NULL AND watched_at >= $2 AND watched_at < $3
          GROUP BY seat ORDER BY count(*) DESC, seat LIMIT 1`,
        [userId, ...range],
      ),
      this.db.query<{ n: string; avg: string | null }>(
        `SELECT count(*) AS n, avg(stars) AS avg FROM ratings WHERE user_id = $1 AND rated_at >= $2 AND rated_at < $3`,
        [userId, ...range],
      ),
    ]);
    const perMonth = Array.from({ length: 12 }, () => 0);
    for (const m of months.rows) perMonth[m.month - 1] = Number(m.n);
    const t = totals.rows[0]!;
    return {
      year,
      films: Number(t.films),
      hours: Math.round(Number(t.seconds) / 360) / 10,
      together: Number(t.together),
      topGenres: genres.rows.map((g) => ({ genre: g.genre, count: Number(g.n) })),
      months: perMonth,
      favouriteSeat: seats.rows[0]?.seat ?? null,
      ratings: { count: Number(rated.rows[0]?.n ?? 0), average: rated.rows[0]?.avg ? Math.round(Number(rated.rows[0].avg) * 10) / 10 : null },
    };
  }

  /** Films out soon, in release order. */
  async calendar(userId: string, from: string, limit: number): Promise<Card[]> {
    const { rows } = await this.db.query<Card>(
      `SELECT m.*, (w.user_id IS NOT NULL) AS watched FROM movies m
         LEFT JOIN watched w ON w.movie_id = m.id AND w.user_id = $1
        WHERE m.release_date >= $2 AND m.source = 'tmdb'
        ORDER BY m.release_date, m.popularity DESC LIMIT $3`,
      [userId, from, limit],
    );
    return rows;
  }

  /** Today's pick: the same film all day for everyone, from what is in cinemas or plays in full. */
  async tonight(userId: string, day: string): Promise<Card | undefined> {
    const { rows } = await this.db.query<Card>(
      `SELECT m.*, (w.user_id IS NOT NULL) AS watched FROM movies m
         LEFT JOIN watched w ON w.movie_id = m.id AND w.user_id = $1
        WHERE NOT m.hidden AND m.backdrop_url IS NOT NULL AND (m.trailer_key IS NOT NULL OR m.torrent_url IS NOT NULL)
          AND (m.id IN (SELECT movie_id FROM movie_lists WHERE list IN ('now_playing', 'popular')) OR m.torrent_url IS NOT NULL)
        ORDER BY md5(m.id::text || $2) LIMIT 1`,
      [userId, day],
    );
    return rows[0];
  }
}
