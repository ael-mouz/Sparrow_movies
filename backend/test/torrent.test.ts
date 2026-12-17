import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buffer } from 'node:stream/consumers';
import { afterEach, describe, expect, it } from 'vitest';
import { decode, encode } from '../src/torrent/bencode.js';
import { TorrentEngine } from '../src/torrent/engine.js';
import { mainVideo, parseTorrent } from '../src/torrent/metainfo.js';
import { parseCompactPeers } from '../src/torrent/tracker.js';
import { makeTorrent, startSeeder, startTracker, startWebSeed } from './torrent-fixtures.js';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((c) => c()));
});
const tmp = () => mkdtemp(path.join(os.tmpdir(), 'torrent-'));

const once = (e: TorrentEngine, ev: 'done') => new Promise<void>((r) => e.once(ev, () => r()));

describe('bencode', () => {
  it('round-trips nested values with sorted keys', () => {
    const v = { b: [1, Buffer.from('x')], a: { n: -42 } };
    const enc = encode(v);
    expect(enc.toString()).toBe('d1:ad1:ni-42ee1:bli1e1:xee');
    expect(decode(enc).value).toEqual({ a: { n: -42 }, b: [1, Buffer.from('x')] });
  });

  it.each(['i01e', 'l', '5:ab', 'd1:a', 'x', 'i99999999999999999999e'])('rejects malformed input %s', (bad) => {
    expect(() => decode(Buffer.from(bad))).toThrow(/bencode/);
  });

  it('survives deeply nested input without blowing the stack', () => {
    expect(() => decode(Buffer.from('l'.repeat(10_000)))).toThrow(/too deep/);
  });
});

describe('metainfo', () => {
  it('parses files, trackers, web seeds, and hashes the raw info dict', () => {
    const data = randomBytes(40_000);
    const { torrent } = makeTorrent('Night of the Living Dead', [
      { path: ['film.mkv'], data },
      { path: ['subs', 'en.srt'], data: Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nHi\n') },
    ], 16384, { announce: Buffer.from('udp://tracker.example:6969'), 'url-list': [Buffer.from('https://archive.org/download/x/')] });
    const meta = parseTorrent(torrent);
    expect(meta.files.map((f) => f.path)).toEqual(['Night of the Living Dead/film.mkv', 'Night of the Living Dead/subs/en.srt']);
    expect(meta.files[1]!.offset).toBe(40_000);
    expect(meta.trackers).toEqual(['udp://tracker.example:6969']);
    expect(meta.webSeeds).toEqual(['https://archive.org/download/x/']);
    expect(meta.infoHash).toHaveLength(20);
    expect(mainVideo(meta)?.path).toMatch(/film\.mkv$/);
  });

  it('prefers the copy browsers play over a bigger original', () => {
    const { torrent } = makeTorrent('item', [
      { path: ['original.mpeg'], data: randomBytes(30_000) },
      { path: ['film_512kb.mp4'], data: randomBytes(8_000) },
      { path: ['film.ogv'], data: randomBytes(9_000) },
    ], 16384);
    expect(mainVideo(parseTorrent(torrent))?.path).toBe('item/film_512kb.mp4');
  });

  it('refuses paths that escape the download folder', () => {
    const { torrent } = makeTorrent('ok', [{ path: ['..', '..', 'etc', 'passwd'], data: Buffer.from('x') }], 16384);
    expect(() => parseTorrent(torrent)).toThrow(/unsafe/);
  });

  it('decodes compact peer lists', () => {
    expect(parseCompactPeers(Buffer.from([127, 0, 0, 1, 0x1a, 0xe1]))).toEqual([{ host: '127.0.0.1', port: 6881 }]);
  });
});

describe('engine', () => {
  const PIECE = 32 * 1024;

  async function setup(size = PIECE * 20 + 1234) {
    const data = randomBytes(size);
    const { torrent } = makeTorrent('movie.mp4', [{ path: [], data }], PIECE);
    return { data, meta: parseTorrent(torrent), dir: await tmp() };
  }

  it('finds peers through an HTTP tracker and downloads every piece from two partial seeders', async () => {
    const { data, meta, dir } = await setup();
    const even = new Set([...Array(meta.pieces.length).keys()].filter((i) => i % 2 === 0));
    const odd = new Set([...Array(meta.pieces.length).keys()].filter((i) => i % 2 === 1));
    const s1 = await startSeeder({ infoHash: meta.infoHash, data, pieceLength: PIECE, pieces: even });
    const s2 = await startSeeder({ infoHash: meta.infoHash, data, pieceLength: PIECE, pieces: odd });
    const tracker = await startTracker([
      { host: '127.0.0.1', port: s1.port },
      { host: '127.0.0.1', port: s2.port },
    ]);
    cleanups.push(s1.close, s2.close, tracker.close);

    const engine = new TorrentEngine({ ...meta, trackers: [tracker.url] }, { dir });
    cleanups.push(() => engine.stop());
    const finished = once(engine, 'done');
    await engine.start();
    await finished;

    expect(tracker.seen[0]).toContain(`info_hash=${[...meta.infoHash].map((b) => `%${b.toString(16).padStart(2, '0')}`).join('')}`);
    expect(s1.served.blocks).toBeGreaterThan(0);
    expect(s2.served.blocks).toBeGreaterThan(0);
    expect((await readFile(path.join(dir, 'movie.mp4'))).equals(data)).toBe(true);
  });

  it('streams a range from the middle before the download is complete', async () => {
    const { data, meta, dir } = await setup(PIECE * 200);
    const seeder = await startSeeder({ infoHash: meta.infoHash, data, pieceLength: PIECE });
    cleanups.push(seeder.close);
    const engine = new TorrentEngine(meta, { dir, noTrackers: true });
    cleanups.push(() => engine.stop());
    engine.addPeer({ host: '127.0.0.1', port: seeder.port });
    await engine.start();

    const file = mainVideo(meta)!;
    const start = PIECE * 150 + 100;
    const end = start + PIECE * 3;
    const got = await buffer(engine.createReadStream(file, start, end));
    expect(got.equals(data.subarray(start, end + 1))).toBe(true);
    expect(engine.done).toBe(false);
  });

  it('throws away pieces that fail the SHA-1 check and gets them elsewhere', async () => {
    const { data, meta, dir } = await setup();
    const bad = await startSeeder({ infoHash: meta.infoHash, data, pieceLength: PIECE, corrupt: new Set([0, 1, 2, 3, 4, 5]) });
    const good = await startSeeder({ infoHash: meta.infoHash, data, pieceLength: PIECE });
    cleanups.push(bad.close, good.close);
    const engine = new TorrentEngine(meta, { dir, noTrackers: true });
    cleanups.push(() => engine.stop());
    engine.addPeer({ host: '127.0.0.1', port: bad.port });
    const finished = once(engine, 'done');
    await engine.start();
    setTimeout(() => engine.addPeer({ host: '127.0.0.1', port: good.port }), 200);
    await finished;
    expect((await readFile(path.join(dir, 'movie.mp4'))).equals(data)).toBe(true);
  }, 15_000);

  it('falls back to HTTP web seeds when there are no peers', async () => {
    const a = randomBytes(PIECE * 3 + 10);
    const b = randomBytes(PIECE * 2);
    const { torrent } = makeTorrent('Film', [
      { path: ['film.webm'], data: a },
      { path: ['extra.webm'], data: b },
    ], PIECE);
    const seed = await startWebSeed({ '/items/Film/film.webm': a, '/items/Film/extra.webm': b });
    cleanups.push(seed.close);
    const meta = { ...parseTorrent(torrent), webSeeds: [`${seed.url}/items/`] };
    const dir = await tmp();
    const engine = new TorrentEngine(meta, { dir, noTrackers: true });
    cleanups.push(() => engine.stop());
    const finished = once(engine, 'done');
    await engine.start();
    await finished;
    expect((await readFile(path.join(dir, 'Film/film.webm'))).equals(a)).toBe(true);
    expect((await readFile(path.join(dir, 'Film/extra.webm'))).equals(b)).toBe(true);
  });

  it('resumes from its saved state without downloading again', async () => {
    const { data, meta, dir } = await setup();
    const seeder = await startSeeder({ infoHash: meta.infoHash, data, pieceLength: PIECE });
    cleanups.push(seeder.close);
    const first = new TorrentEngine(meta, { dir, noTrackers: true });
    first.addPeer({ host: '127.0.0.1', port: seeder.port });
    const finished = once(first, 'done');
    await first.start();
    await finished;
    await first.stop();
    const served = seeder.served.blocks;

    const second = new TorrentEngine(meta, { dir, noTrackers: true });
    cleanups.push(() => second.stop());
    const again = once(second, 'done');
    await second.start();
    await again;
    expect(seeder.served.blocks).toBe(served);
    const head = await buffer(second.createReadStream(mainVideo(meta)!, 0, 9));
    expect(head.equals(data.subarray(0, 10))).toBe(true);
  });
});
