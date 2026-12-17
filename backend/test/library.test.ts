import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { luceneEscape, toSourceMovie } from '../src/movies/sources/archive.js';
import { parseList } from '../src/movies/sources/legittorrents.js';
import { splitTitleYear, type MovieSource, type SourceMovie } from '../src/movies/sources/types.js';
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

  it('escapes search terms for archive.org queries', () => {
    expect(luceneEscape('a:b (c) "d"')).toBe('a\\:b \\(c\\) \\"d\\"');
  });

  it('splits titles and years from release names', () => {
    expect(splitTitleYear('Big.Buck.Bunny.(2008).[1080p]')).toEqual({ title: 'Big Buck Bunny', year: 2008 });
    expect(splitTitleYear('Sintel')).toEqual({ title: 'Sintel', year: null });
  });

  it('reads a LegitTorrents list page (sample markup, not yet checked against the live site)', () => {
    const id = 'a'.repeat(40);
    const html = `<table><tr><td><a href="index.php?page=torrent-details&amp;id=${id}">Sintel (2010) &amp; extras</a></td>
      <td><a href="download.php?id=${id}&amp;f=Sintel.torrent">dl</a></td><td>42</td><td>3</td></tr></table>`;
    expect(parseList(html)).toEqual([
      expect.objectContaining({
        sourceId: id,
        title: 'Sintel',
        year: 2010,
        popularity: 42,
        torrentUrl: `http://www.legittorrents.info/download.php?id=${id}&f=Sintel.torrent`,
      }),
    ]);
  });
});

describe.skipIf(!TEST_DB)('library', () => {
  let t: Awaited<ReturnType<typeof testApp>>;
  const archive = new FakeSource('archive', Array.from({ length: 60 }, (_, i) => film('archive', i)));
  const legit = new FakeSource('legittorrents', [film('legittorrents', 900, { title: 'Sintel', year: 2010, genres: ['Animation'] })]);
  let b: ReturnType<typeof browser>;

  beforeAll(async () => {
    t = await testApp({}, [archive, legit, new BrokenSource()]);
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
    expect(p3.body.items).toHaveLength(61 - 48);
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

  it('filters by genre and year range and sorts by year', async () => {
    const res = await b.get('/api/library?genre=Horror&yearFrom=1930&yearTo=1935&sort=year&order=asc');
    const years = res.body.items.map((m: { year: number }) => m.year);
    expect(years.length).toBeGreaterThan(0);
    expect(years).toEqual([...years].sort());
    expect(years.every((y: number) => y >= 1930 && y <= 1935)).toBe(true);
    expect(res.body.items.every((m: { genres: string[] }) => m.genres.includes('Horror'))).toBe(true);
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
