import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { browser, newUser, TEST_DB, testApp } from './helpers.js';

type T = Awaited<ReturnType<typeof testApp>>;

describe.skipIf(!TEST_DB)('your own lists, ratings and progress', () => {
  let t: T;
  let full: string;
  let trailerOnly: string;
  let upcoming: string;

  beforeAll(async () => {
    t = await testApp();
    const insert = async (sql: string) => (await t.db.query<{ id: string }>(sql)).rows[0]!.id;
    full = await insert(
      `INSERT INTO movies (source, source_id, title, year, torrent_url, backdrop_url, genres)
       VALUES ('archive', 'free-film', 'Free Film', 1960, 'https://archive.org/download/free-film/free-film_archive.torrent', 'https://example.org/b.jpg', '{Horror}') RETURNING id`,
    );
    trailerOnly = await insert(`INSERT INTO movies (source, source_id, title, year, trailer_key) VALUES ('tmdb', '501', 'New Film', 2026, 'abc') RETURNING id`);
    upcoming = await insert(
      `INSERT INTO movies (source, source_id, title, year, release_date) VALUES ('tmdb', '502', 'Later Film', 2027, now() + interval '20 days') RETURNING id`,
    );
  });
  afterAll(() => t.close());

  const member = async () => {
    const b = browser(t.app);
    await b.post('/api/auth/register').send(newUser());
    return b;
  };

  it('keeps these routes for signed-in members', async () => {
    const b = browser(t.app);
    expect((await b.get('/api/me/watchlist')).status).toBe(401);
    expect((await b.put(`/api/movies/${full}/rating`).send({ stars: 4 })).status).toBe(401);
  });

  it('adds and removes a film from the watchlist, with a reminder for a later release', async () => {
    const b = await member();
    expect((await b.put(`/api/movies/${full}/watchlist`).send({})).status).toBe(204);
    expect((await b.put(`/api/movies/${upcoming}/watchlist`).send({ remind: true })).status).toBe(204);
    let list = (await b.get('/api/me/watchlist')).body.items as { id: string; remind: boolean }[];
    expect(list.map((m) => m.id).sort()).toEqual([full, upcoming].sort());
    expect(list.find((m) => m.id === upcoming)?.remind).toBe(true);

    expect((await b.delete(`/api/movies/${full}/watchlist`)).status).toBe(204);
    list = (await b.get('/api/me/watchlist')).body.items;
    expect(list.map((m) => m.id)).toEqual([upcoming]);
    expect((await b.get(`/api/movies/${full}`)).body.personal).toMatchObject({ inWatchlist: false });

    expect((await b.put('/api/movies/00000000-0000-0000-0000-000000000000/watchlist').send({})).status).toBe(404);
  });

  it('rates a film and returns the community average', async () => {
    const a = await member();
    const b = await member();
    expect((await a.put(`/api/movies/${full}/rating`).send({ stars: 5 })).body).toMatchObject({ average: 5, count: 1 });
    expect((await b.put(`/api/movies/${full}/rating`).send({ stars: 2 })).body).toMatchObject({ average: 3.5, count: 2 });
    expect((await b.put(`/api/movies/${full}/rating`).send({ stars: null })).body).toMatchObject({ average: 5, count: 1 });
    expect((await a.put(`/api/movies/${full}/rating`).send({ stars: 9 })).status).toBe(400);
  });

  it('saves progress, offers it to continue, and leaves a stub once the film is finished', async () => {
    const b = await member();
    expect((await b.put(`/api/movies/${full}/progress`).send({ position: 600, duration: 5400, seat: 'D6' })).status).toBe(204);
    const cont = (await b.get('/api/me/continue')).body.items as { id: string; progress: { position: number } }[];
    expect(cont[0]).toMatchObject({ id: full, progress: { position: 600 } });

    expect((await b.put(`/api/movies/${full}/progress`).send({ position: 5300, duration: 5400, seat: 'D6' })).status).toBe(204);
    expect((await b.get('/api/me/continue')).body.items).toEqual([]);
    const stubs = (await b.get('/api/me/stubs')).body.stubs as { movie: { id: string }; seat: string; finished: boolean }[];
    expect(stubs[0]).toMatchObject({ movie: { id: full }, seat: 'D6', finished: true });

    const year = (await b.get(`/api/me/year?year=${new Date().getUTCFullYear()}`)).body;
    expect(year).toMatchObject({ films: 1, favouriteSeat: 'D6' });
    expect(year.months).toHaveLength(12);

    expect((await b.put(`/api/movies/${trailerOnly}/progress`).send({ position: 10, duration: 100 })).status).toBe(422);
    expect((await b.put(`/api/movies/${full}/progress`).send({ position: 10, duration: 100, seat: 'nope' })).status).toBe(400);
  });

  it('lists the release calendar and picks one film for tonight', async () => {
    const b = await member();
    const cal = (await b.get('/api/library/calendar')).body.items as { id: string; releaseDate: string }[];
    expect(cal.map((m) => m.id)).toEqual([upcoming]);
    const tonight = (await b.get('/api/library/tonight')).body.movie;
    expect(tonight?.id).toBe(full);
    // the same pick all day
    expect((await b.get('/api/library/tonight')).body.movie?.id).toBe(full);
  });

  it('answers the public stats without a session', async () => {
    const res = await browser(t.app).get('/api/stats');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ free: 1, upcoming: 1 });
    expect(res.headers['cache-control']).toContain('public');
  });
});
