import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/session.js';
import { HttpError } from '../http/errors.js';
import type { MoviesRepo } from '../movies/repo.js';
import type { UsersRepo } from '../users/repo.js';
import type { TorrentFile } from '../torrent/metainfo.js';
import type { TorrentEngine } from '../torrent/engine.js';
import { probe, transcodeArgs, type ProbeResult } from './ffmpeg.js';
import { StorageFullError, type ActiveDownload, type DownloadManager } from './manager.js';

const NATIVE: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm' };
const LANG = /^[a-z]{2}$/;

const extOf = (f: TorrentFile) => f.path.split('.').pop()!.toLowerCase();

/** archive.org serves every file of an item at /download/<item>/<path inside the item's torrent>. */
export function archiveFileUrl(identifier: string, torrentPath: string): string {
  const inside = torrentPath.split('/').slice(1).map(encodeURIComponent).join('/');
  return `https://archive.org/download/${encodeURIComponent(identifier)}/${inside}`;
}

/** Serves bytes of a torrent file with HTTP Range support, waiting for pieces as they download. */
function sendRange(req: Request, res: Response, engine: TorrentEngine, file: TorrentFile, type: string) {
  const size = file.length;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  let start = 0;
  let end = size - 1;
  if (m && (m[1] || m[2])) {
    if (m[1]) {
      start = Number(m[1]);
      if (m[2]) end = Math.min(Number(m[2]), size - 1);
    } else {
      start = Math.max(0, size - Number(m[2]));
    }
    if (start > end || start >= size) {
      res.status(416).set('Content-Range', `bytes */${size}`).end();
      return;
    }
    res.status(206).set('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  res.set({ 'Accept-Ranges': 'bytes', 'Content-Type': type, 'Content-Length': String(end - start + 1), 'Cache-Control': 'no-store' });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = engine.createReadStream(file, start, end);
  res.on('close', () => stream.destroy());
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

export interface StreamDeps {
  movies: MoviesRepo;
  users: UsersRepo;
  downloads: DownloadManager;
  /** fetches subtitles from an online service (OpenSubtitles) when the torrent has none */
  fetchSubtitles?: (movie: { id: string; imdb_id: string | null }, langs: string[]) => Promise<void>;
  /** play archive.org films from archive.org itself, which saves this server's outbound traffic */
  directArchive?: boolean;
  media: {
    sign: (userId: string, movieId: string) => string;
    verify: (token: string, movieId: string) => string | undefined;
    /** the web app's origin, allowed to load media cross-origin */
    origin: string;
  };
}

export function streamRoutes({ movies, users, downloads, fetchSubtitles, media, directArchive = false }: StreamDeps) {
  const api = Router();
  /** ffmpeg reads the raw file back from us over loopback HTTP, so it can seek with Range requests. */
  const internal = Router();
  const internalKey = randomBytes(24).toString('hex');
  const probes = new Map<string, Promise<ProbeResult>>();
  let port = 0;

  const internalUrl = (movieId: string) => `http://127.0.0.1:${port}/internal/raw/${movieId}?key=${internalKey}`;

  internal.get('/internal/raw/:id', async (req, res, next) => {
    const remote = req.socket.remoteAddress ?? '';
    if (req.query.key !== internalKey || !/^(::ffff:)?127\.0\.0\.1$|^::1$/.test(remote)) return next(new HttpError(404, 'Not found'));
    const movie = await movies.byId(String(req.params.id));
    if (!movie) return next(new HttpError(404, 'Not found'));
    const dl = await downloads.open(movie);
    sendRange(req, res, dl.engine, dl.video, 'application/octet-stream');
  });

  async function openFor(req: Request): Promise<{ dl: ActiveDownload; movieId: string; imdb: string | null; language: string | null; archiveId: string | null }> {
    const movie = await movies.byId(String(req.params.id));
    if (!movie) throw new HttpError(404, 'Movie not found');
    if (!movie.torrent_url) throw new HttpError(404, 'Only the trailer of this film is available');
    try {
      const archiveId = movie.source === 'archive' ? movie.source_id : null;
      return { dl: await downloads.open(movie), movieId: movie.id, imdb: movie.imdb_id, language: movie.language, archiveId };
    } catch (err) {
      console.info(`[stream] ${movie.id}: ${(err as Error).message}`);
      if (err instanceof StorageFullError) throw new HttpError(503, 'The projector room is full right now. Try again in a few minutes.');
      throw new HttpError(502, 'This movie cannot be downloaded right now');
    }
  }

  function probeOnce(movieId: string): Promise<ProbeResult> {
    let p = probes.get(movieId);
    if (!p) {
      p = probe(internalUrl(movieId));
      probes.set(movieId, p);
    }
    return p;
  }

  // video and subtitle URLs work with the session cookie or with their signed token
  api.use(['/stream/:id/video', '/stream/:id/subtitles/:file'], (req, res, next) => {
    const t = req.query.t;
    if (!req.userId && typeof t === 'string') req.userId = media.verify(t, String(req.params.id));
    if (req.headers.origin === media.origin) {
      res.set({ 'Access-Control-Allow-Origin': media.origin, Vary: 'Origin', 'Cross-Origin-Resource-Policy': 'cross-origin' });
    }
    next();
  });
  api.use('/stream', requireAuth);

  api.get('/stream/:id/info', async (req, res) => {
    const { dl, movieId, imdb, language, archiveId } = await openFor(req);
    await movies.markWatched(req.userId!, movieId);
    await downloads.touch(movieId);
    const native = NATIVE[extOf(dl.video)];
    const info = native ? null : await probeOnce(movieId);

    // English subtitles always, plus the viewer's language when the film is in another one
    const me = await users.byId(req.userId!);
    const wanted = new Set(['en']);
    if (me && me.language !== (language ?? 'en')) wanted.add(me.language);
    let langs = await downloads.subtitleLanguages(movieId, dl);
    const missing = fetchSubtitles ? await downloads.claimLookups(movieId, [...wanted].filter((l) => !langs.includes(l))) : [];
    if (missing.length && fetchSubtitles) {
      await fetchSubtitles({ id: movieId, imdb_id: imdb }, missing).catch((err: Error) => console.info(`[subtitles] ${err.message}`));
      langs = await downloads.subtitleLanguages(movieId, dl);
    }

    const token = media.sign(req.userId!, movieId);
    res.json({
      mode: native ? 'direct' : 'transcode',
      duration: info?.duration ?? null,
      progress: Math.round(dl.engine.progress * 1000) / 10,
      peers: dl.engine.peerCount,
      subtitles: langs.map((l) => ({ language: l, url: `/api/stream/${movieId}/subtitles/${l}.vtt?t=${token}` })),
      videoUrl: `/api/stream/${movieId}/video?t=${token}`,
      ...(directArchive && archiveId && native ? { directUrl: archiveFileUrl(archiveId, dl.video.path) } : {}),
    });
  });

  api.get('/stream/:id/video', async (req, res) => {
    const { dl, movieId } = await openFor(req);
    await downloads.touch(movieId);
    const native = NATIVE[extOf(dl.video)];
    if (native) return sendRange(req, res, dl.engine, dl.video, native);

    const { start } = z.object({ start: z.coerce.number().min(0).max(86_400).default(0) }).parse(req.query);
    const info = await probeOnce(movieId);
    const ff = spawn('ffmpeg', transcodeArgs(internalUrl(movieId), info, start), { stdio: ['ignore', 'pipe', 'ignore'] });
    res.set({ 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store' });
    ff.stdout.pipe(res);
    const kill = () => ff.kill('SIGKILL');
    res.on('close', kill);
    ff.on('error', () => res.destroy());
    ff.on('close', () => res.end());
  });

  api.get('/stream/:id/subtitles/:file', async (req, res) => {
    const lang = String(req.params.file).replace(/\.vtt$/, '');
    if (!LANG.test(lang)) throw new HttpError(404, 'Not found');
    const { dl, movieId } = await openFor(req);
    const vtt = await downloads.subtitle(movieId, lang, dl);
    if (!vtt) throw new HttpError(404, 'No subtitles in this language');
    res.type('text/vtt').send(vtt);
  });

  return { api, internal, setPort: (p: number) => (port = p) };
}
