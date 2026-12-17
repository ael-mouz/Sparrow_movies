import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Extras } from '../src/movies/extras.js';
import type { Tmdb, TmdbExtras } from '../src/movies/metadata/tmdb.js';
import { MoviesRepo, type MovieRow } from '../src/movies/repo.js';
import { TEST_DB, testApp } from './helpers.js';

const tmdbExtras: TmdbExtras = {
  tagline: 'Every frame a door.',
  status: 'Released',
  originalTitle: null,
  budget: 1_000_000,
  revenue: 5_000_000,
  homepage: null,
  votes: 900,
  companies: [{ name: 'North Light', logoUrl: null }],
  countries: ['FR'],
  languages: ['French'],
  collection: null,
  certification: '12',
  keywords: ['cinema'],
  gallery: ['https://image.tmdb.org/t/p/w1280/a.jpg'],
  videos: [],
  providers: null,
  externalIds: { imdb: 'tt0000001', wikidata: 'Q42', facebook: null, instagram: null, twitter: null },
  reviews: [],
  related: [{ source: 'tmdb', sourceId: '77', tmdbId: 77, title: 'Next Door', year: 2020, summary: null, coverUrl: null, genres: [], torrentUrl: null, popularity: 1 }],
};

describe.skipIf(!TEST_DB)('film extras', () => {
  let t: Awaited<ReturnType<typeof testApp>>;
  let movie: MovieRow;
  beforeAll(async () => {
    t = await testApp();
    const { rows } = await t.db.query<MovieRow>(`INSERT INTO movies (source, source_id, title, tmdb_id) VALUES ('tmdb', '5', 'Door', 5) RETURNING *`);
    movie = rows[0]!;
  });
  afterAll(() => t.close());

  it('joins TMDb, OMDb and Wikipedia once, then serves the stored copy', async () => {
    const tmdb = { extras: vi.fn(async () => tmdbExtras) } as unknown as Tmdb;
    const fetcher = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.includes('omdbapi')) {
        return Response.json({ Response: 'True', imdbRating: '7.9', imdbVotes: '12,000', Awards: '2 wins', Ratings: [{ Source: 'Rotten Tomatoes', Value: '91%' }] });
      }
      if (u.includes('wikidata')) return Response.json({ entities: { Q42: { sitelinks: { enwiki: { title: 'Door (film)' } } } } });
      if (u.includes('en.wikipedia')) return Response.json({ extract: 'Door is a 2021 film about a door that opens onto other films, and the people who walk through it.' });
      return new Response(null, { status: 404 });
    });
    const extras = new Extras(t.db, new MoviesRepo(t.db), tmdb, 'key', fetcher as typeof fetch);
    const body = await extras.get(movie);
    expect(body?.tmdb.tagline).toBe('Every frame a door.');
    expect(body?.omdb).toMatchObject({ imdbRating: '7.9', rottenTomatoes: '91%', awards: '2 wins' });
    expect(body?.wiki[0]).toMatchObject({ lang: 'en', title: 'Door (film)' });
    expect(body?.tmdb.related).toEqual([{ source: 'tmdb', sourceId: '77' }]);
    // the related film is now in the catalog
    expect((await t.db.query(`SELECT 1 FROM movies WHERE source = 'tmdb' AND source_id = '77'`)).rowCount).toBe(1);

    await extras.get(movie);
    expect(tmdb.extras).toHaveBeenCalledTimes(1);
  });

  it('answers null without TMDb, and never throws when TMDb fails', async () => {
    expect(await new Extras(t.db, new MoviesRepo(t.db), null, null).get({ ...movie, id: '00000000-0000-0000-0000-000000000001' })).toBeNull();
    const broken = { extras: vi.fn(async () => { throw new Error('down'); }) } as unknown as Tmdb;
    expect(await new Extras(t.db, new MoviesRepo(t.db), broken, null).get({ ...movie, id: '00000000-0000-0000-0000-000000000002' })).toBeNull();
  });
});
