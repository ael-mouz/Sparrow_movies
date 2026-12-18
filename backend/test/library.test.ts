import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Tmdb } from '../src/movies/metadata/tmdb.js';
import { MoviesRepo } from '../src/movies/repo.js';
import { luceneEscape, toSourceMovie } from '../src/movies/sources/archive.js';
import { BlenderSource } from '../src/movies/sources/blender.js';
import { parseCategory, parseMovie } from '../src/movies/sources/publicdomaintorrents.js';
import { cleanTitle, splitTitleYear, type MovieSource, type SourceMovie } from '../src/movies/sources/types.js';
import { browser, newUser, TEST_DB, testApp } from './helpers.js';

const film = (source: string, i: number, over: Partial<SourceMovie> = {}): SourceMovie => ({
  source,
  sourceId: `${source}-${i}`,
  title: `Film ${String(i).padStart(3, '0')}`,
  year: 1920 + (i % 60),
  summary: null,
  coverUrl: null,
  genres: i % 2 ? ['Horror'] : ['Comedy'],
  torrentUrl: `https://example.org/${i}.torrent`,
  popularity: i,
  ...over,
});

class FakeSource implements MovieSource {
  searches: string[] = [];
  constructor(
    readonly name: string,
    private readonly all: SourceMovie[],
  ) {}
  async popular(page: number) {
    return [...this.all].sort((a, b) => b.popularity - a.popularity).slice((page - 1) * 50, page * 50);
  }
  async search(q: string) {
    this.searches.push(q);
    return this.all.filter((m) => m.title.toLowerCase().includes(q.toLowerCase()));
  }
}

class BrokenSource implements MovieSource {
  readonly name = 'broken';
  async popular(): Promise<SourceMovie[]> {
    throw new Error('down');
  }
  async search(): Promise<SourceMovie[]> {
    throw new Error('down');
  }
}

describe('source parsers', () => {
  it('maps an archive.org search document', () => {
    const m = toSourceMovie({
      identifier: 'night_of_the_living_dead',
      title: 'Night of the Living Dead',
      year: '1968',
      description: '<p>Zombies <b>attack</b>.</p>',
      subject: 'Horror; Zombies',
      downloads: 1234,
    })!;
    expect(m).toMatchObject({
      title: 'Night of the Living Dead',
      year: 1968,
      summary: 'Zombies attack .',
      genres: ['Horror', 'Zombies'],
      popularity: 1234,
      torrentUrl: 'https://archive.org/download/night_of_the_living_dead/night_of_the_living_dead_archive.torrent',
    });
    expect(toSourceMovie({ identifier: '../etc', title: 'x' })).toBeNull();
  });

  it('cleans upload titles and hides recent uploads without an open licence', () => {
    expect(cleanTitle('The Shadows Edge 捕风追影☯ (720p)')).toBe('The Shadows Edge');
    expect(cleanTitle('Metropolis [1080p] HD')).toBe('Metropolis');
    expect(cleanTitle('捕风追影')).toBe('捕风追影');
    const doc = { identifier: 'new-film', title: 'New Film (720p)', year: '2025' };
    expect(toSourceMovie(doc)).toMatchObject({ title: 'New Film', hidden: true });
    expect(toSourceMovie({ ...doc, licenseurl: 'https://creativecommons.org/licenses/by/4.0/' })).toMatchObject({ hidden: false });
    expect(toSourceMovie({ ...doc, year: '1951' })).toMatchObject({ hidden: false });
  });

  it('escapes search terms for archive.org queries', () => {
    expect(luceneEscape('a:b (c) "d"')).toBe('a\\:b \\(c\\) \\"d\\"');
  });

  it('splits titles and years from release names', () => {
    expect(splitTitleYear('Big.Buck.Bunny.(2008).[1080p]')).toEqual({ title: 'Big Buck Bunny', year: 2008 });
    expect(splitTitleYear('Sintel')).toEqual({ title: 'Sintel', year: null });
  });

  it('reads the Public Domain Torrents title list', () => {
    const html = `<ul><li><a href="nshowmovie.html?movieid=836">A Bucket of Blood</a> <img src="ipod.jpg"></li>
      <li><a href="https://www.publicdomaintorrents.info/nshowmovie.html?movieid=374">Abilene Town</a></li>
      <li><a href="nshowmovie.html?movieid=836">A Bucket of Blood</a></li></ul>`;
    expect(parseCategory(html)).toEqual([
      { id: '836', title: 'A Bucket of Blood' },
      { id: '374', title: 'Abilene Town' },
    ]);
  });

  it('reads a Public Domain Torrents film page and prefers its MP4 torrent', () => {
    const bt = 'http://www.publicdomaintorrents.com/bt/btdownload.php?type=torrent&amp;file=';
    const html = `<img src="yellow-star.gif"><img src="yellow-star.gif"><img src="grabs/hdsale.png"><img src="grabs/abucketofbloodgrab.JPG">
      <a href="${bt}A_Bucket_of_Blood.avi.torrent">AVI</a><a href="${bt}A_Bucket_of_Blood.mp4.torrent">iPod</a>
      <a href="${bt}A_Bucket_of_Blood_PSP.MP4.torrent">PSP</a>`;
    expect(parseMovie(html, { id: '836', title: 'A Bucket of Blood' })).toEqual(
      expect.objectContaining({
        source: 'publicdomaintorrents',
        sourceId: '836',
        title: 'A Bucket of Blood',
        popularity: 2,
        coverUrl: 'https://www.publicdomaintorrents.info/grabs/abucketofbloodgrab.JPG',
        torrentUrl: 'http://www.publicdomaintorrents.com/bt/btdownload.php?type=torrent&file=A_Bucket_of_Blood_PSP.MP4.torrent',
      }),
    );
    expect(parseMovie('<p>no torrent here</p>', { id: '1', title: 'X' })).toBeNull();
  });

  it('lists the Blender open films and finds them by title', async () => {
    const blender = new BlenderSource();
    expect((await blender.popular(1)).map((f) => f.title)).toContain('Sintel');
    expect(await blender.popular(2)).toEqual([]);
    expect((await blender.search('tears steel', 1)).map((f) => f.torrentUrl)).toEqual(['https://webtorrent.io/torrents/tears-of-steel.torrent']);
  });
});

describe('TMDb catalog', () => {
  it('turns a TMDb list into trailer-only catalog entries with genre names', async () => {
    const fetchMock = vi.fn(async (url: string | URL) => {
      const u = new URL(String(url));
      if (u.pathname.endsWith('/genre/movie/list')) return Response.json({ genres: [{ id: 28, name: 'Action' }] });
      return Response.json({
        results: [
          { id: 7, title: 'Future Film', release_date: '2026-11-20', overview: 'Soon.', poster_path: '/p.jpg', genre_ids: [28, 99], popularity: 12.5 },
          { id: 8, title: 'Hidden', adult: true },
          { title: 'no id' },
        ],
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const films = await new Tmdb('key').list('now_playing', 1);
      expect(films).toEqual([
        expect.objectContaining({ source: 'tmdb', sourceId: '7', tmdbId: 7, year: 2026, releaseDate: '2026-11-20', genres: ['Action'], torrentUrl: null, popularity: 1250, coverUrl: 'https://image.tmdb.org/t/p/w500/p.jpg' }),
      ]);
      expect(String(fetchMock.mock.calls.find((c) => String(c[0]).includes('now_playing'))![0])).toContain('page=1');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe.skipIf(!TEST_DB)('library', () => {
  let t: Awaited<ReturnType<typeof testApp>>;
  const archive = new FakeSource('archive', Array.from({ length: 60 }, (_, i) => film('archive', i)));
  const legit = new FakeSource('legittorrents', [film('legittorrents', 900, { title: 'Sintel', year: 2010, genres: ['Animation'] })]);
  const trailers = new FakeSource('tmdb', [film('tmdb', 950, { title: 'Brand New Release', year: 2026, torrentUrl: null, popularity: 0, tmdbId: 950 })]);
  let b: ReturnType<typeof browser>;

  beforeAll(async () => {
    t = await testApp({}, [archive, legit, trailers, new BrokenSource()]);
    await t.library.refreshCatalog();
    b = browser(t.app);
    await b.post('/api/auth/register').send(newUser());
  });
  afterAll(() => t.close());

  it('is only for logged-in users', async () => {
    expect((await browser(t.app).get('/api/library')).status).toBe(401);
  });

  it('shows the most popular films first, 24 per page, with more pages loaded on demand', async () => {
    const p1 = await b.get('/api/library');
    expect(p1.status).toBe(200);
    expect(p1.body.items).toHaveLength(24);
    expect(p1.body.items[0].title).toBe('Sintel');
    expect(p1.body.hasMore).toBe(true);
    expect(p1.body.items[0]).toEqual(
      expect.objectContaining({ id: expect.any(String), year: 2010, rating: null, watched: false, coverUrl: null }),
    );
    const p3 = await b.get('/api/library?page=3');
    expect(p3.body.items).toHaveLength(62 - 48);
    expect(p3.body.hasMore).toBe(false);
  });

  it('searches every source and sorts results by name', async () => {
    const res = await b.get('/api/library?q=film 01');
    expect(archive.searches).toContain('film 01');
    expect(legit.searches).toContain('film 01');
    expect(res.body.items.map((m: { title: string }) => m.title)).toEqual(
      Array.from({ length: 10 }, (_, i) => `Film 01${i}`),
    );
  });

  it('falls back to close spellings and suggests while typing', async () => {
    const res = await b.get('/api/library?q=flim 012');
    expect(res.body.fuzzy).toBe(true);
    expect(res.body.items.map((m: { title: string }) => m.title)).toContain('Film 012');
    const s = await b.get('/api/library/suggest?q=film 01');
    expect(s.status).toBe(200);
    expect(s.body.items.length).toBeGreaterThan(0);
    expect(s.body.items.length).toBeLessThanOrEqual(8);
    expect(s.body.items[0].title).toMatch(/^Film 01/);
  });

  it('never lists a hidden film', async () => {
    const { rows } = await t.db.query<{ id: string }>(`UPDATE movies SET hidden = true WHERE title = 'Film 013' RETURNING id`);
    expect((await b.get(`/api/movies/${rows[0]!.id}`)).status).toBe(404);
    const all = await b.get('/api/library?sort=name&order=asc&yearFrom=1920');
    expect(all.body.items.map((m: { title: string }) => m.title)).not.toContain('Film 013');
    await t.db.query(`UPDATE movies SET hidden = false WHERE id = $1`, [rows[0]!.id]);
  });

  it('filters by genre and year range and sorts by year', async () => {
    const res = await b.get('/api/library?genre=Horror&yearFrom=1930&yearTo=1935&sort=year&order=asc');
    const years = res.body.items.map((m: { year: number }) => m.year);
    expect(years.length).toBeGreaterThan(0);
    expect(years).toEqual([...years].sort());
    expect(years.every((y: number) => y >= 1930 && y <= 1935)).toBe(true);
    expect(res.body.items.every((m: { genres: string[] }) => m.genres.includes('Horror'))).toBe(true);
  });

  it('tells films that play in full from trailer-only ones, and can show only the former', async () => {
    const all = await b.get('/api/library?q=Brand New');
    expect(all.body.items).toEqual([expect.objectContaining({ title: 'Brand New Release', playable: false, hasTrailer: false })]);
    expect((await b.get('/api/library?q=Brand New&playable=1')).body.items).toEqual([]);
    expect((await b.get(`/api/stream/${all.body.items[0].id}/info`)).status).toBe(404);
    expect((await b.get('/api/library?playable=yes')).status).toBe(400);
  });

  it('builds the browse rows from TMDb lists and the newest full films', async () => {
    await new MoviesRepo(t.db).setList('now_playing', [{ source: 'tmdb', sourceId: 'tmdb-950' }]);
    const res = await b.get('/api/library/rows');
    expect(res.status).toBe(200);
    const rows = Object.fromEntries(res.body.rows.map((r: { id: string; items: { title: string; playable: boolean }[] }) => [r.id, r.items]));
    expect(rows.now_playing.map((m: { title: string }) => m.title)).toEqual(['Brand New Release']);
    expect(rows.free[0]).toEqual(expect.objectContaining({ title: 'Sintel', playable: true }));
    expect(rows.free.every((m: { playable: boolean }) => m.playable)).toBe(true);
    expect(rows.free).toHaveLength(20);
  });

  it('lists genres', async () => {
    const res = await b.get('/api/library/genres');
    expect(res.body.genres).toEqual(expect.arrayContaining(['Horror', 'Comedy', 'Animation']));
  });

  it.each([
    ['sort', 'sort=title;DROP TABLE movies'],
    ['page', 'page=-1'],
    ['rating', 'minRating=11'],
    ['year', 'yearFrom=abc'],
  ])('rejects an invalid %s with 400', async (_l, qs) => {
    expect((await b.get(`/api/library?${qs}`)).status).toBe(400);
  });

  it('treats SQL and LIKE wildcards in searches as text', async () => {
    const res = await b.get(`/api/library?q=${encodeURIComponent("%' OR 1=1 --")}`);
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
  });

  it('shows a movie page and handles comments, editable only by their author', async () => {
    const list = await b.get('/api/library?q=Sintel');
    const id = list.body.items[0].id;
    const movie = await b.get(`/api/movies/${id}`);
    expect(movie.body).toMatchObject({ title: 'Sintel', commentCount: 0, cast: { directors: [], actors: [] } });

    const posted = await b.post(`/api/movies/${id}/comments`).send({ body: '  <script>alert(1)</script> great  ' });
    expect(posted.status).toBe(201);
    expect(posted.body.body).toBe('<script>alert(1)</script> great'); // stored as text; React escapes it
    expect((await b.post(`/api/movies/${id}/comments`).send({ body: '' })).status).toBe(400);
    expect((await b.post(`/api/movies/${id}/comments`).send({ body: 'x'.repeat(1001) })).status).toBe(400);

    const other = browser(t.app);
    await other.post('/api/auth/register').send(newUser());
    expect((await other.patch(`/api/comments/${posted.body.id}`).send({ body: 'hacked' })).status).toBe(403);
    expect((await other.delete(`/api/comments/${posted.body.id}`)).status).toBe(403);

    expect((await b.patch(`/api/comments/${posted.body.id}`).send({ body: 'edited' })).body.body).toBe('edited');
    const listed = await other.get(`/api/movies/${id}/comments`);
    expect(listed.body.comments[0]).toMatchObject({ body: 'edited', author: { username: expect.any(String) } });
    expect((await b.get(`/api/movies/${id}`)).body.commentCount).toBe(1);
    expect((await b.delete(`/api/comments/${posted.body.id}`)).status).toBe(204);
    expect((await b.get('/api/movies/00000000-0000-0000-0000-000000000000')).status).toBe(404);
  });
});
