import request from 'supertest';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import type http from 'node:http';
import type net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MovieSource, SourceMovie } from '../src/movies/sources/types.js';
import { srtToVtt, subtitleLanguage } from '../src/stream/subtitles.js';
import { browser, newUser, ORIGIN, TEST_DB, testApp } from './helpers.js';
import { makeTorrent, startWebSeed } from './torrent-fixtures.js';

const run = promisify(execFile);

describe('subtitle helpers', () => {
  it('converts SRT to WebVTT and drops unsafe markup', () => {
    const vtt = srtToVtt('\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Hi</i> <script>x</script>\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nBye\r\n');
    expect(vtt).toBe('WEBVTT\n\n00:00:01.000 --> 00:00:02.500\n<i>Hi</i> x\n\n00:00:03.000 --> 00:00:04.000\nBye\n');
  });

  it.each([
    ['Movie.en.srt', 'en'],
    ['subs/French.srt', 'fr'],
    ['Movie.spa.srt', 'es'],
    ['Movie.srt', 'en'],
  ])('guesses the language of %s', (file, lang) => {
    expect(subtitleLanguage(file)).toBe(lang);
  });
});

async function makeVideo(dir: string, name: string, args: string[]) {
  const out = path.join(dir, name);
  await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=10:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', ...args, '-shortest', out]);
  return readFile(out);
}

describe.skipIf(!TEST_DB)('streaming', () => {
  let t: Awaited<ReturnType<typeof testApp>>;
  let server: http.Server;
  let base: string;
  let b: ReturnType<typeof browser>;
  const closers: (() => Promise<void>)[] = [];
  const ids: Record<string, string> = {};
  const srt = '1\n00:00:00,500 --> 00:00:02,000\nHello cinema\n';

  beforeAll(async () => {
    const work = await mkdtemp(path.join(os.tmpdir(), 'videos-'));
    const mkv = await makeVideo(work, 'a.mkv', ['-c:v', 'mpeg4', '-c:a', 'libmp3lame']).catch(() =>
      makeVideo(work, 'a.mkv', ['-c:v', 'mpeg4', '-c:a', 'aac']),
    );
    const mp4 = await makeVideo(work, 'b.mp4', ['-c:v', 'libx264', '-c:a', 'aac', '-movflags', '+faststart']);

    const PIECE = 16 * 1024;
    const mkvT = makeTorrent('Old Film', [
      { path: ['old.film.mkv'], data: mkv },
      { path: ['old.film.en.srt'], data: Buffer.from(srt) },
    ], PIECE);
    const mp4T = makeTorrent('new.mp4', [{ path: [], data: mp4 }], PIECE);
    const seed = await startWebSeed({ '/Old Film/old.film.mkv': mkv, '/Old Film/old.film.en.srt': Buffer.from(srt), '/new.mp4': mp4 });
    closers.push(seed.close);

    // serve the .torrent files with the web seed added
    const { encode, decode } = await import('../src/torrent/bencode.js');
    const withSeed = (buf: Buffer, url: string) => {
      const d = decode(buf).value as Record<string, never>;
      return encode({ ...d, 'url-list': [Buffer.from(url)] });
    };
    const torrents = await startWebSeed({});
    closers.push(torrents.close);
    const tdir = await mkdtemp(path.join(os.tmpdir(), 'torrents-'));
    await writeFile(path.join(tdir, 'old.torrent'), withSeed(mkvT.torrent, `${seed.url}/`));
    await writeFile(path.join(tdir, 'new.torrent'), withSeed(mp4T.torrent, `${seed.url}/new.mp4`));
    const httpMod = await import('node:http');
    const tserver = httpMod.createServer(async (req, res) => {
      res.end(await readFile(path.join(tdir, path.basename(req.url ?? ''))).catch(() => Buffer.alloc(0)));
    });
    await new Promise<void>((r) => tserver.listen(0, '127.0.0.1', () => r()));
    const tport = (tserver.address() as net.AddressInfo).port;
    closers.push(() => new Promise((r) => tserver.close(() => r())));

    const movie = (id: string, title: string, url: string): SourceMovie => ({
      source: 'archive', sourceId: id, title, year: 1950, summary: null, coverUrl: null, genres: [], torrentUrl: url, popularity: 1,
    });
    const source: MovieSource = {
      name: 'archive',
      popular: async () => [
        movie('old', 'Old Film', `http://127.0.0.1:${tport}/old.torrent`),
        movie('new', 'New Film', `http://127.0.0.1:${tport}/new.torrent`),
        movie('evil', 'Evil Film', 'http://evil.example/x.torrent'),
      ],
      search: async () => [],
    };

    t = await testApp({}, [source], ['127.0.0.1']);
    await t.library.refreshCatalog();
    server = t.app.listen(0, '127.0.0.1');
    await new Promise<void>((r) => server.once('listening', () => r()));
    const port = (server.address() as net.AddressInfo).port;
    t.setPort(port);
    base = `http://127.0.0.1:${port}`;
    b = browser(t.app);
    await b.post('/api/auth/register').send(newUser({ language: 'en' }));
    for (const m of (await b.get('/api/library')).body.items) ids[m.title] = m.id;
  }, 60_000);

  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    await t.close();
    await Promise.all(closers.map((c) => c()));
  });

  it('plays mp4 directly with byte ranges, while downloading', async () => {
    const info = await b.get(`/api/stream/${ids['New Film']}/info`);
    expect(info.status).toBe(200);
    expect(info.body.mode).toBe('direct');
    const res = await b.get(`/api/stream/${ids['New Film']}/video`).set('Range', 'bytes=0-99');
    expect(res.status).toBe(206);
    expect(res.headers['content-type']).toBe('video/mp4');
    expect(res.headers['content-range']).toMatch(/^bytes 0-99\/\d+$/);
    expect(Buffer.from(res.body).subarray(4, 8).toString()).toBe('ftyp');
    expect((await b.get(`/api/stream/${ids['New Film']}/video`).set('Range', 'bytes=999999999-')).status).toBe(416);
  });

  it('marks the film as watched once playback starts', async () => {
    const list = await b.get('/api/library');
    const film = list.body.items.find((m: { title: string }) => m.title === 'New Film');
    expect(film.watched).toBe(true);
    expect(list.body.items.find((m: { title: string }) => m.title === 'Evil Film').watched).toBe(false);
  });

  it('converts mkv on the fly to fragmented mp4 the browser can play', async () => {
    const info = await b.get(`/api/stream/${ids['Old Film']}/info`);
    expect(info.body).toMatchObject({ mode: 'transcode', subtitles: [{ language: 'en' }] });
    expect(info.body.duration).toBeGreaterThan(3);

    const cookie = (await b.agent.jar.getCookie('sid', { domain: '127.0.0.1', path: '/' } as never)) ?? null;
    const res = await fetch(`${base}/api/stream/${ids['Old Film']}/video?start=1`, {
      headers: { Origin: ORIGIN, Cookie: `sid=${(cookie as { value: string } | null)?.value ?? ''}` },
    });
    expect(res.headers.get('content-type')).toBe('video/mp4');
    const out = Buffer.from(await res.arrayBuffer());
    const file = path.join(os.tmpdir(), `out-${Date.now()}.mp4`);
    await writeFile(file, out);
    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', file]);
    expect(stdout.split('\n').filter(Boolean).sort()).toEqual(['aac', 'h264']);
  }, 60_000);

  it('serves subtitles found in the torrent as WebVTT', async () => {
    const res = await b.get(`/api/stream/${ids['Old Film']}/subtitles/en.vtt`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/vtt/);
    expect(res.text).toContain('00:00:00.500 --> 00:00:02.000\nHello cinema');
    expect((await b.get(`/api/stream/${ids['Old Film']}/subtitles/zz.vtt`)).status).toBe(404);
    expect((await b.get(`/api/stream/${ids['Old Film']}/subtitles/..%2F..%2Fx.vtt`)).status).toBe(404);
    expect((await b.get(`/api/movies/${ids['Old Film']}`)).body.subtitles).toEqual(['en']);
  });

  it('serves media to a signed URL without the cookie, for that movie only', async () => {
    const info = await b.get(`/api/stream/${ids['Old Film']}/info`);
    const sub = info.body.subtitles[0].url as string;
    expect(sub).toMatch(/\?t=/);
    const anon = request(t.app);
    const ok = await anon.get(sub).set('Origin', ORIGIN);
    expect(ok.status).toBe(200);
    expect(ok.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(ok.headers['cross-origin-resource-policy']).toBe('cross-origin');
    const token = new URL(sub, ORIGIN).searchParams.get('t')!;
    expect((await anon.get(`/api/stream/${ids['New Film']}/subtitles/en.vtt?t=${token}`)).status).toBe(401);
    expect((await anon.get(`/api/stream/${ids['Old Film']}/info?t=${token}`)).status).toBe(401);
    const foreign = await anon.get(sub).set('Origin', 'https://evil.example');
    expect(foreign.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('refuses torrents from hosts that are not known sources', async () => {
    expect((await b.get(`/api/stream/${ids['Evil Film']}/info`)).status).toBe(502);
  });

  it('keeps the raw internal route closed to outsiders', async () => {
    const res = await fetch(`${base}/internal/raw/${ids['Old Film']}?key=guess`);
    expect(res.status).toBe(404);
    expect((await browser(t.app).get(`/api/stream/${ids['Old Film']}/info`)).status).toBe(401);
  });

  it('erases films nobody watched for a month', async () => {
    await t.db.query(`UPDATE downloads SET last_watched = now() - interval '31 days' WHERE movie_id = $1`, [ids['New Film']]);
    const erased = await t.downloads.cleanup();
    expect(erased).toEqual([ids['New Film']]);
    expect(existsSync(path.join(t.env.STORAGE_DIR, 'movies', ids['New Film']!))).toBe(false);
    expect(existsSync(path.join(t.env.STORAGE_DIR, 'movies', ids['Old Film']!))).toBe(true);
  });
});

describe('archiveFileUrl', () => {
  it('points at the file inside the archive.org item', async () => {
    const { archiveFileUrl } = await import('../src/stream/routes.js');
    expect(archiveFileUrl('night_of_the_living_dead', 'night_of_the_living_dead/Night Of The Living Dead.mp4')).toBe(
      'https://archive.org/download/night_of_the_living_dead/Night%20Of%20The%20Living%20Dead.mp4',
    );
  });
});
