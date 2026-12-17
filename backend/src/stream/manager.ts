import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type pg from 'pg';
import { buffer } from 'node:stream/consumers';
import type { MovieRow } from '../movies/repo.js';
import { TorrentEngine } from '../torrent/engine.js';
import { mainVideo, parseTorrent, type Metainfo, type TorrentFile } from '../torrent/metainfo.js';
import { SUBTITLE_EXT, srtToVtt, subtitleLanguage } from './subtitles.js';

const MAX_TORRENT_BYTES = 5 * 1024 * 1024;
const MAX_SUBTITLE_BYTES = 2 * 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface ActiveDownload {
  movieId: string;
  engine: TorrentEngine;
  video: TorrentFile;
  subtitleFiles: TorrentFile[];
}

export interface ManagerOptions {
  storageDir: string;
  /** hosts we accept .torrent files from (exact or subdomain), to avoid fetching arbitrary URLs */
  allowedTorrentHosts: string[];
  /** tests only: skip trackers */
  noTrackers?: boolean;
}

export class DownloadManager {
  private readonly active = new Map<string, Promise<ActiveDownload>>();
  private cleanupTimer?: NodeJS.Timeout;

  constructor(
    private readonly db: pg.Pool,
    private readonly opts: ManagerOptions,
  ) {}

  private dir(...parts: string[]) {
    return path.join(this.opts.storageDir, ...parts);
  }

  private hostAllowed(url: URL): boolean {
    return (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      this.opts.allowedTorrentHosts.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))
    );
  }

  /** Downloads a .torrent file, following redirects only to allowed hosts. */
  async fetchTorrent(rawUrl: string): Promise<Buffer> {
    let url = new URL(rawUrl);
    for (let hop = 0; hop < 5; hop++) {
      if (!this.hostAllowed(url)) throw new Error(`torrent host not allowed: ${url.hostname}`);
      const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        url = new URL(res.headers.get('location')!, url);
        continue;
      }
      if (!res.ok) throw new Error(`torrent download answered ${res.status}`);
      const len = Number(res.headers.get('content-length') ?? 0);
      if (len > MAX_TORRENT_BYTES) throw new Error('torrent file too large');
      const body = Buffer.from(await res.arrayBuffer());
      if (body.length > MAX_TORRENT_BYTES) throw new Error('torrent file too large');
      return body;
    }
    throw new Error('too many redirects');
  }

  private async metainfo(movie: MovieRow): Promise<Metainfo> {
    const cached = this.dir('torrents', `${movie.id}.torrent`);
    try {
      return parseTorrent(await readFile(cached));
    } catch {
      if (!movie.torrent_url) throw new Error('no torrent for this movie');
      const buf = await this.fetchTorrent(movie.torrent_url);
      const meta = parseTorrent(buf);
      await mkdir(path.dirname(cached), { recursive: true });
      await writeFile(cached, buf);
      return meta;
    }
  }

  /** Starts (or reuses) the download of a movie. Downloading continues in the background until complete. */
  open(movie: MovieRow): Promise<ActiveDownload> {
    let p = this.active.get(movie.id);
    if (!p) {
      p = this.start(movie);
      this.active.set(movie.id, p);
      p.catch(() => this.active.delete(movie.id));
    }
    return p;
  }

  private async start(movie: MovieRow): Promise<ActiveDownload> {
    const meta = await this.metainfo(movie);
    const video = mainVideo(meta);
    if (!video) throw new Error('this torrent has no video file');
    const dir = this.dir('movies', movie.id);
    const engine = new TorrentEngine(meta, { dir, noTrackers: this.opts.noTrackers });
    const videoPath = engine.filePath(video);
    await this.db.query(
      `INSERT INTO downloads (movie_id, status, file_path, size_bytes, last_watched) VALUES ($1, 'downloading', $2, $3, now())
       ON CONFLICT (movie_id) DO UPDATE SET last_watched = now(), status = CASE WHEN downloads.status = 'complete' THEN 'complete' ELSE 'downloading' END`,
      [movie.id, videoPath, video.length],
    );
    engine.on('done', () => {
      void this.db.query(`UPDATE downloads SET status = 'complete' WHERE movie_id = $1`, [movie.id]).catch(() => {});
    });
    await engine.start();
    return { movieId: movie.id, engine, video, subtitleFiles: meta.files.filter((f) => SUBTITLE_EXT.test(f.path)) };
  }

  /** For tests and the cleanup job. */
  async stop(movieId: string): Promise<void> {
    const p = this.active.get(movieId);
    this.active.delete(movieId);
    if (p) await (await p.catch(() => null))?.engine.stop();
  }

  async stopAll(): Promise<void> {
    clearInterval(this.cleanupTimer);
    await Promise.all([...this.active.keys()].map((id) => this.stop(id)));
  }

  async touch(movieId: string): Promise<void> {
    await this.db.query('UPDATE downloads SET last_watched = now() WHERE movie_id = $1', [movieId]);
  }

  // ---------------------------------------------------------------- subtitles

  /** Subtitle languages available for a movie: files inside the torrent plus ones fetched from OpenSubtitles. */
  async subtitleLanguages(movieId: string, dl?: ActiveDownload): Promise<string[]> {
    const langs = new Set<string>();
    for (const f of dl?.subtitleFiles ?? []) langs.add(subtitleLanguage(f.path));
    const { rows } = await this.db.query<{ language: string }>('SELECT language FROM subtitles WHERE movie_id = $1', [movieId]);
    for (const r of rows) langs.add(r.language);
    return [...langs].sort((a, b) => (a === 'en' ? -1 : b === 'en' ? 1 : a.localeCompare(b)));
  }

  /** WebVTT text for a language, converting (and caching) a subtitle file from the torrent if needed. */
  async subtitle(movieId: string, lang: string, dl?: ActiveDownload): Promise<string | null> {
    const { rows } = await this.db.query<{ file_path: string }>(
      'SELECT file_path FROM subtitles WHERE movie_id = $1 AND language = $2',
      [movieId, lang],
    );
    if (rows[0]) return readFile(rows[0].file_path, 'utf8').catch(() => null);
    const file = dl?.subtitleFiles.find((f) => subtitleLanguage(f.path) === lang && f.length <= MAX_SUBTITLE_BYTES);
    if (!dl || !file) return null;
    const raw = await buffer(dl.engine.createReadStream(file));
    return this.saveSubtitle(movieId, lang, srtToVtt(raw.toString('utf8')));
  }

  async saveSubtitle(movieId: string, lang: string, vtt: string): Promise<string> {
    const file = this.dir('subtitles', movieId, `${lang}.vtt`);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, vtt);
    await this.db.query(
      `INSERT INTO subtitles (movie_id, language, file_path) VALUES ($1, $2, $3)
       ON CONFLICT (movie_id, language) DO UPDATE SET file_path = EXCLUDED.file_path`,
      [movieId, lang, file],
    );
    return vtt;
  }

  // ---------------------------------------------------------------- 30-day cleanup

  startCleanup(): void {
    void this.cleanup();
    this.cleanupTimer = setInterval(() => void this.cleanup(), DAY_MS);
  }

  /** Erases movies nobody watched for `days` days. */
  async cleanup(days = 30): Promise<string[]> {
    const { rows } = await this.db.query<{ movie_id: string }>(
      `SELECT movie_id FROM downloads WHERE last_watched < now() - make_interval(days => $1)`,
      [days],
    );
    for (const { movie_id } of rows) {
      await this.stop(movie_id);
      await rm(this.dir('movies', movie_id), { recursive: true, force: true });
      await rm(this.dir('subtitles', movie_id), { recursive: true, force: true });
      await rm(this.dir('torrents', `${movie_id}.torrent`), { force: true });
      await this.db.query('DELETE FROM subtitles WHERE movie_id = $1', [movie_id]);
      await this.db.query('DELETE FROM downloads WHERE movie_id = $1', [movie_id]);
    }
    return rows.map((r) => r.movie_id);
  }
}
