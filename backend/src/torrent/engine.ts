import { createHash, randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { constants } from 'node:fs';
import { mkdir, open, readFile, writeFile, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { Bitfield } from './bitfield.js';
import type { Metainfo, TorrentFile } from './metainfo.js';
import { BLOCK_SIZE, PeerConnection } from './peer.js';
import { announce, type Peer } from './tracker.js';

const MAX_PEERS = 40;
const MAX_INFLIGHT_PER_PEER = 12;
const REQUEST_TIMEOUT_MS = 20_000;
const READAHEAD_PIECES = 24;
const MAX_WEBSEED_JOBS = 3;
const TICK_MS = 1000;

interface PendingPiece {
  index: number;
  data: Buffer;
  received: Set<number>;
  /** begin -> time requested */
  requested: Map<number, number>;
  viaWebSeed: boolean;
  /** peers that sent blocks of this piece, blamed if the hash check fails */
  sources: Set<PeerConnection>;
}

export interface EngineEvents {
  piece: [index: number];
  done: [];
  error: [err: Error];
}

export interface EngineOptions {
  /** where the torrent's files are written */
  dir: string;
  /** port we announce (we don't accept incoming connections, but trackers require one) */
  port?: number;
  /** skip trackers (tests) */
  noTrackers?: boolean;
}

/**
 * Our own BitTorrent downloader. It downloads pieces in the order a viewer needs them
 * (from the current playback position forward, then the rest), verifies every piece with
 * SHA-1, writes it to disk, and lets readers stream a file while it is still downloading.
 * Sources: peers from HTTP/UDP trackers (BEP 3, 15) and HTTP web seeds (BEP 19).
 */
export class TorrentEngine extends EventEmitter<EngineEvents> {
  readonly have: Bitfield;
  readonly peerId = Buffer.concat([Buffer.from('-SP0001-'), randomBytes(12)]);
  private readonly peers = new Map<string, PeerConnection>();
  private readonly known = new Map<string, Peer>();
  private readonly failed = new Map<string, number>();
  private readonly strikes = new Map<string, number>();
  private readonly banned = new Set<string>();
  private readonly pending = new Map<number, PendingPiece>();
  private readonly files = new Map<string, Promise<FileHandle>>();
  /** playback positions (piece index) of open readers */
  private readonly cursors = new Set<{ piece: number }>();
  private webSeedJobs = 0;
  private timer?: NodeJS.Timeout;
  private nextAnnounce = 0;
  private stopped = false;
  private downloaded = 0;
  private saveTimer?: NodeJS.Timeout;

  constructor(
    readonly meta: Metainfo,
    private readonly opts: EngineOptions,
  ) {
    super();
    this.have = new Bitfield(meta.pieces.length);
    this.setMaxListeners(0); // one 'piece' listener per waiting reader
  }

  private get statePath() {
    return path.join(this.opts.dir, `.${this.meta.infoHash.toString('hex')}.bitfield`);
  }

  get done(): boolean {
    return this.have.full();
  }

  get progress(): number {
    return this.have.count() / this.meta.pieces.length;
  }

  get peerCount(): number {
    return [...this.peers.values()].filter((p) => !p.isClosed).length;
  }

  async start(): Promise<void> {
    await mkdir(this.opts.dir, { recursive: true });
    try {
      const saved = await readFile(this.statePath);
      saved.copy(this.have.bytes, 0, 0, this.have.bytes.length);
    } catch {
      // first run
    }
    if (this.done) {
      this.emit('done');
      return;
    }
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    clearInterval(this.timer);
    clearTimeout(this.saveTimer);
    for (const p of this.peers.values()) p.close();
    this.peers.clear();
    await this.saveState();
    await Promise.all([...this.files.values()].map((f) => f.then((h) => h.close()).catch(() => {})));
    this.files.clear();
  }

  addPeer(peer: Peer): void {
    this.known.set(`${peer.host}:${peer.port}`, peer);
  }

  // ---------------------------------------------------------------- scheduling

  private tick(): void {
    if (this.stopped || this.done) return;
    if (!this.opts.noTrackers && Date.now() >= this.nextAnnounce) void this.announceAll();
    this.connectPeers();
    this.expireRequests();
    for (const peer of this.peers.values()) this.fill(peer);
    this.runWebSeeds();
  }

  private async announceAll(): Promise<void> {
    this.nextAnnounce = Date.now() + 5 * 60_000;
    const left = this.meta.length - this.have.count() * this.meta.pieceLength;
    await Promise.allSettled(
      this.meta.trackers.map(async (url) => {
        const res = await announce(url, {
          infoHash: this.meta.infoHash,
          peerId: this.peerId,
          port: this.opts.port ?? 6881,
          uploaded: 0,
          downloaded: this.downloaded,
          left: Math.max(0, left),
          event: 'started',
        });
        for (const p of res.peers) this.addPeer(p);
        this.nextAnnounce = Math.min(this.nextAnnounce, Date.now() + Math.max(60, res.interval) * 1000);
      }),
    );
  }

  private connectPeers(): void {
    for (const [addr, peer] of this.peers) if (peer.isClosed) this.peers.delete(addr);
    for (const [addr, p] of this.known) {
      if (this.peers.size >= MAX_PEERS) break;
      if (this.peers.has(addr) || this.banned.has(addr) || (this.failed.get(addr) ?? 0) > Date.now()) continue;
      const conn = new PeerConnection(addr, p.host, p.port, this.meta.infoHash, this.peerId, this.meta.pieces.length);
      this.peers.set(addr, conn);
      conn.on('unchoke', () => this.fill(conn));
      conn.on('choke', () => {
        for (const key of conn.inflight) this.forgetRequest(key);
      });
      conn.on('have', () => this.fill(conn));
      conn.on('bitfield', () => this.fill(conn));
      conn.on('block', (i, b, d) => void this.onBlock(conn, i, b, d));
      conn.on('close', () => {
        this.failed.set(addr, Date.now() + 30_000);
        for (const key of conn.inflight) this.forgetRequest(key);
      });
    }
  }

  private forgetRequest(key: string): void {
    const [i, b] = key.split(':').map(Number) as [number, number];
    this.pending.get(i)?.requested.delete(b);
  }

  private expireRequests(): void {
    const now = Date.now();
    for (const piece of this.pending.values()) {
      for (const [begin, at] of piece.requested) if (now - at > REQUEST_TIMEOUT_MS) piece.requested.delete(begin);
    }
  }

  /** Pieces we want, most urgent first. */
  private *wanted(): Generator<number> {
    const seen = new Set<number>();
    const cursors = [...this.cursors].map((c) => c.piece).sort((a, b) => a - b);
    for (const start of cursors) {
      for (let i = start; i < Math.min(start + READAHEAD_PIECES, this.meta.pieces.length); i++) {
        if (!this.have.get(i) && !seen.has(i)) {
          seen.add(i);
          yield i;
        }
      }
    }
    for (let i = 0; i < this.meta.pieces.length; i++) if (!this.have.get(i) && !seen.has(i)) yield i;
  }

  private pieceSize(index: number): number {
    const last = this.meta.pieces.length - 1;
    return index === last ? this.meta.length - last * this.meta.pieceLength : this.meta.pieceLength;
  }

  private pendingPiece(index: number): PendingPiece {
    let p = this.pending.get(index);
    if (!p) {
      p = { index, data: Buffer.alloc(this.pieceSize(index)), received: new Set(), requested: new Map(), viaWebSeed: false, sources: new Set() };
      this.pending.set(index, p);
    }
    return p;
  }

  private fill(peer: PeerConnection): void {
    if (peer.choked || peer.isClosed || this.stopped) return;
    let budget = MAX_INFLIGHT_PER_PEER - peer.inflight.size;
    if (budget <= 0) return;
    let scanned = 0;
    for (const index of this.wanted()) {
      if (budget <= 0 || ++scanned > 400) break;
      if (!peer.has.get(index)) continue;
      const piece = this.pendingPiece(index);
      if (piece.viaWebSeed) continue;
      const size = piece.data.length;
      for (let begin = 0; begin < size && budget > 0; begin += BLOCK_SIZE) {
        if (piece.received.has(begin) || piece.requested.has(begin)) continue;
        piece.requested.set(begin, Date.now());
        peer.request(index, begin, Math.min(BLOCK_SIZE, size - begin));
        budget--;
      }
    }
  }

  private async onBlock(peer: PeerConnection, index: number, begin: number, data: Buffer): Promise<void> {
    const piece = this.pending.get(index);
    if (!piece || this.have.get(index) || begin % BLOCK_SIZE !== 0 || begin + data.length > piece.data.length) return;
    data.copy(piece.data, begin);
    piece.sources.add(peer);
    piece.received.add(begin);
    piece.requested.delete(begin);
    this.downloaded += data.length;
    if (piece.received.size * BLOCK_SIZE >= piece.data.length) await this.completePiece(piece);
    this.fill(peer);
  }

  private async completePiece(piece: PendingPiece): Promise<void> {
    this.pending.delete(piece.index);
    const hash = createHash('sha1').update(piece.data).digest();
    if (!hash.equals(this.meta.pieces[piece.index]!)) {
      // corrupt: blame the senders (two strikes and they're out); the piece is requested again
      for (const peer of piece.sources) {
        const strikes = (this.strikes.get(peer.addr) ?? 0) + 1;
        this.strikes.set(peer.addr, strikes);
        if (strikes >= 2) {
          this.banned.add(peer.addr);
          peer.close();
        }
      }
      return;
    }
    await this.writeRange(piece.index * this.meta.pieceLength, piece.data);
    this.have.set(piece.index);
    this.scheduleSave();
    this.emit('piece', piece.index);
    if (this.done) {
      await this.saveState();
      for (const p of this.peers.values()) p.close();
      clearInterval(this.timer);
      this.emit('done');
    }
  }

  // ---------------------------------------------------------------- web seeds (BEP 19)

  private runWebSeeds(): void {
    if (this.meta.webSeeds.length === 0) return;
    const peersServing = [...this.peers.values()].filter((p) => !p.choked && !p.isClosed).length;
    if (peersServing >= 4) return; // the swarm is healthy enough
    for (const index of this.wanted()) {
      if (this.webSeedJobs >= MAX_WEBSEED_JOBS) break;
      const piece = this.pendingPiece(index);
      if (piece.viaWebSeed || piece.requested.size > 0 || piece.received.size > 0) continue;
      piece.viaWebSeed = true;
      this.webSeedJobs++;
      void this.fetchFromWebSeed(piece).finally(() => {
        this.webSeedJobs--;
        piece.viaWebSeed = false;
      });
    }
  }

  private webSeedUrl(seed: string, file: TorrentFile): string {
    const parts = file.path.split('/').map(encodeURIComponent);
    if (this.meta.files.length === 1) return seed.endsWith('/') ? `${seed}${parts.join('/')}` : seed;
    return `${seed.replace(/\/?$/, '/')}${parts.join('/')}`;
  }

  private async fetchFromWebSeed(piece: PendingPiece): Promise<void> {
    const start = piece.index * this.meta.pieceLength;
    const end = start + piece.data.length;
    for (const seed of this.meta.webSeeds) {
      try {
        for (const f of this.meta.files) {
          const from = Math.max(start, f.offset);
          const to = Math.min(end, f.offset + f.length);
          if (from >= to) continue;
          const res = await fetch(this.webSeedUrl(seed, f), {
            headers: { Range: `bytes=${from - f.offset}-${to - f.offset - 1}` },
            signal: AbortSignal.timeout(30_000),
          });
          if (res.status !== 206) throw new Error(`web seed answered ${res.status}`);
          const body = Buffer.from(await res.arrayBuffer());
          if (body.length !== to - from) throw new Error('web seed short read');
          body.copy(piece.data, from - start);
        }
        this.downloaded += piece.data.length;
        piece.received = new Set(Array.from({ length: Math.ceil(piece.data.length / BLOCK_SIZE) }, (_, i) => i * BLOCK_SIZE));
        await this.completePiece(piece);
        return;
      } catch {
        // try the next seed
      }
    }
  }

  // ---------------------------------------------------------------- disk

  private handle(file: TorrentFile): Promise<FileHandle> {
    let h = this.files.get(file.path);
    if (!h) {
      const full = path.resolve(this.opts.dir, file.path);
      if (!full.startsWith(path.resolve(this.opts.dir) + path.sep)) return Promise.reject(new Error('unsafe path'));
      h = mkdir(path.dirname(full), { recursive: true }).then(() => open(full, constants.O_RDWR | constants.O_CREAT, 0o644));
      this.files.set(file.path, h);
    }
    return h;
  }

  private async writeRange(offset: number, data: Buffer): Promise<void> {
    const end = offset + data.length;
    for (const f of this.meta.files) {
      const from = Math.max(offset, f.offset);
      const to = Math.min(end, f.offset + f.length);
      if (from >= to) continue;
      const h = await this.handle(f);
      await h.write(data, from - offset, to - from, from - f.offset);
    }
  }

  private scheduleSave(): void {
    this.saveTimer ??= setTimeout(() => {
      this.saveTimer = undefined;
      void this.saveState();
    }, 2000);
  }

  private async saveState(): Promise<void> {
    await writeFile(this.statePath, this.have.bytes).catch(() => {});
  }

  /** Path on disk of a file of this torrent. */
  filePath(file: TorrentFile): string {
    return path.join(this.opts.dir, file.path);
  }

  private waitForPiece(index: number): Promise<void> {
    if (this.have.get(index)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const onPiece = (i: number) => {
        if (i === index) {
          cleanup();
          resolve();
        }
      };
      const onStop = () => {
        cleanup();
        reject(new Error('torrent stopped'));
      };
      const cleanup = () => {
        this.off('piece', onPiece);
        this.off('error', onStop);
      };
      this.on('piece', onPiece);
      this.on('error', onStop);
    });
  }

  /**
   * Streams bytes [start, end] (inclusive) of a file, waiting for pieces as needed and
   * steering the downloader towards them.
   */
  createReadStream(file: TorrentFile, start = 0, end = file.length - 1): Readable {
    const cursor = { piece: Math.floor((file.offset + start) / this.meta.pieceLength) };
    let pos = start;
    const CHUNK = 256 * 1024;
    const stream = new Readable({
      highWaterMark: CHUNK,
      read: () => {
        if (pos > end) {
          stream.push(null);
          return;
        }
        const absolute = file.offset + pos;
        const index = Math.floor(absolute / this.meta.pieceLength);
        cursor.piece = index;
        if (!this.have.get(index)) this.tick();
        this.waitForPiece(index)
          .then(async () => {
            const pieceEnd = (index + 1) * this.meta.pieceLength - file.offset;
            const len = Math.min(CHUNK, end - pos + 1, pieceEnd - pos);
            const buf = Buffer.alloc(len);
            const h = await this.handle(file);
            const { bytesRead } = await h.read(buf, 0, len, pos);
            pos += bytesRead;
            stream.push(buf.subarray(0, bytesRead));
          })
          .catch((err: Error) => stream.destroy(err));
      },
      destroy: (err, cb) => {
        this.cursors.delete(cursor);
        cb(err);
      },
    });
    this.cursors.add(cursor);
    stream.once('end', () => this.cursors.delete(cursor));
    return stream;
  }

  /** True when every piece covering bytes [start, end] of the file is on disk. */
  hasRange(file: TorrentFile, start: number, end: number): boolean {
    const first = Math.floor((file.offset + start) / this.meta.pieceLength);
    const last = Math.floor((file.offset + end) / this.meta.pieceLength);
    for (let i = first; i <= last; i++) if (!this.have.get(i)) return false;
    return true;
  }
}
