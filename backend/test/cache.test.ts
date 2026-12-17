import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DownloadManager, StorageFullError } from '../src/stream/manager.js';
import { TEST_DB, testApp } from './helpers.js';

describe.skipIf(!TEST_DB)('restart-safe caches', () => {
  let t: Awaited<ReturnType<typeof testApp>>;
  let movieId: string;
  beforeAll(async () => {
    t = await testApp();
    const { rows } = await t.db.query<{ id: string }>(`INSERT INTO movies (source, source_id, title) VALUES ('archive', 'cache-1', 'Cache') RETURNING id`);
    movieId = rows[0]!.id;
  });
  afterAll(() => t.close());

  it('keeps subtitles in the database', async () => {
    await t.downloads.saveSubtitle(movieId, 'fr', 'WEBVTT\n\n00:00.000 --> 00:01.000\nBonjour\n');
    expect(await t.downloads.subtitle(movieId, 'fr')).toContain('Bonjour');
    expect(await t.downloads.subtitleLanguages(movieId)).toEqual(['fr']);
  });

  it('asks the online service once a day per language', async () => {
    expect(await t.downloads.claimLookups(movieId, ['en', 'fr'])).toEqual(['en', 'fr']);
    expect(await t.downloads.claimLookups(movieId, ['en', 'es'])).toEqual(['es']);
    await t.db.query(`UPDATE subtitle_lookups SET checked_at = now() - interval '25 hours' WHERE language = 'en'`);
    expect(await t.downloads.claimLookups(movieId, ['en'])).toEqual(['en']);
  });

  it('forgets downloads whose files vanished after a restart', async () => {
    await t.db.query(`INSERT INTO downloads (movie_id, status, file_path) VALUES ($1, 'complete', '/nonexistent/film.mp4')`, [movieId]);
    expect(await t.downloads.reconcile()).toBe(1);
    expect((await t.db.query('SELECT 1 FROM downloads')).rowCount).toBe(0);
  });

  it('evicts the least recently watched films to stay under the storage cap', async () => {
    const dm = new DownloadManager(t.db, { storageDir: t.env.STORAGE_DIR, allowedTorrentHosts: [], maxStorageBytes: 1000 });
    const film = async (key: string, size: number, minutesAgo: number) => {
      const { rows } = await t.db.query<{ id: string }>(`INSERT INTO movies (source, source_id, title) VALUES ('archive', $1, $1) RETURNING id`, [key]);
      await t.db.query(
        `INSERT INTO downloads (movie_id, status, file_path, size_bytes, last_watched) VALUES ($1, 'complete', '/x', $2, now() - make_interval(mins => $3))`,
        [rows[0]!.id, size, minutesAgo],
      );
      return rows[0]!.id;
    };
    await film('old', 400, 600);
    const recent = await film('recent', 400, 60);
    const watching = await film('watching', 150, 1);
    const ids = async () => (await t.db.query<{ movie_id: string }>('SELECT movie_id FROM downloads')).rows.map((r) => r.movie_id).sort();

    await dm.makeRoom(movieId, 300); // 950 used: the oldest film goes
    expect(await ids()).toEqual([recent, watching].sort());
    await expect(dm.makeRoom(movieId, 900)).rejects.toBeInstanceOf(StorageFullError); // the film being watched stays
    expect(await ids()).toEqual([watching]);
    await expect(dm.makeRoom(movieId, 5000)).rejects.toBeInstanceOf(StorageFullError);
  });
});
