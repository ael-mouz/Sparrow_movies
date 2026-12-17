import { randomBytes } from 'node:crypto';
import dgram from 'node:dgram';
import { decode, type BValue } from './bencode.js';

export interface Peer {
  host: string;
  port: number;
}

export interface AnnounceParams {
  infoHash: Buffer;
  peerId: Buffer;
  port: number;
  uploaded: number;
  downloaded: number;
  left: number;
  event?: 'started' | 'completed' | 'stopped';
}

export interface AnnounceResult {
  peers: Peer[];
  interval: number;
}

const TIMEOUT_MS = 8000;

/** Percent-encodes raw bytes the way trackers expect for info_hash and peer_id. */
function urlBytes(buf: Buffer): string {
  return [...buf].map((b) => `%${b.toString(16).padStart(2, '0')}`).join('');
}

export function parseCompactPeers(buf: Buffer): Peer[] {
  const peers: Peer[] = [];
  for (let i = 0; i + 6 <= buf.length; i += 6) {
    const port = buf.readUInt16BE(i + 4);
    if (port > 0) peers.push({ host: `${buf[i]}.${buf[i + 1]}.${buf[i + 2]}.${buf[i + 3]}`, port });
  }
  return peers;
}

async function announceHttp(url: string, p: AnnounceParams): Promise<AnnounceResult> {
  const query = [
    `info_hash=${urlBytes(p.infoHash)}`,
    `peer_id=${urlBytes(p.peerId)}`,
    `port=${p.port}`,
    `uploaded=${p.uploaded}`,
    `downloaded=${p.downloaded}`,
    `left=${p.left}`,
    'compact=1',
    'numwant=50',
    ...(p.event ? [`event=${p.event}`] : []),
  ].join('&');
  const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}${query}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`tracker HTTP ${res.status}`);
  const body = decode(Buffer.from(await res.arrayBuffer())).value as Record<string, BValue>;
  const failure = body['failure reason'];
  if (Buffer.isBuffer(failure)) throw new Error(`tracker: ${failure.toString()}`);
  let peers: Peer[] = [];
  const raw = body.peers;
  if (Buffer.isBuffer(raw)) peers = parseCompactPeers(raw);
  else if (Array.isArray(raw)) {
    peers = raw.flatMap((entry) => {
      const d = entry as Record<string, BValue>;
      return Buffer.isBuffer(d.ip) && typeof d.port === 'number' ? [{ host: d.ip.toString(), port: d.port }] : [];
    });
  }
  return { peers, interval: typeof body.interval === 'number' ? body.interval : 1800 };
}

/** UDP tracker protocol, BEP 15. */
function announceUdp(url: string, p: AnnounceParams): Promise<AnnounceResult> {
  const { hostname, port } = new URL(url);
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket('udp4');
    const timer = setTimeout(() => done(new Error('UDP tracker timeout')), TIMEOUT_MS);
    let tx = randomBytes(4);
    const done = (err: Error | null, result?: AnnounceResult) => {
      clearTimeout(timer);
      socket.close();
      if (err) reject(err);
      else resolve(result!);
    };
    socket.on('error', (err) => done(err));
    socket.on('message', (msg) => {
      if (msg.length < 8 || !msg.subarray(4, 8).equals(tx)) return;
      const action = msg.readUInt32BE(0);
      if (action === 3) return done(new Error(`tracker: ${msg.subarray(8).toString()}`));
      if (action === 0 && msg.length >= 16) {
        const connectionId = msg.subarray(8, 16);
        tx = randomBytes(4);
        const req = Buffer.alloc(98);
        connectionId.copy(req, 0);
        req.writeUInt32BE(1, 8);
        tx.copy(req, 12);
        p.infoHash.copy(req, 16);
        p.peerId.copy(req, 36);
        req.writeBigUInt64BE(BigInt(p.downloaded), 56);
        req.writeBigUInt64BE(BigInt(p.left), 64);
        req.writeBigUInt64BE(BigInt(p.uploaded), 72);
        req.writeUInt32BE(p.event ? { completed: 1, started: 2, stopped: 3 }[p.event] : 0, 80);
        req.writeInt32BE(-1, 92); // num_want default
        req.writeUInt16BE(p.port, 96);
        socket.send(req, Number(port), hostname);
        return;
      }
      if (action === 1 && msg.length >= 20) {
        done(null, { interval: msg.readUInt32BE(8), peers: parseCompactPeers(msg.subarray(20)) });
      }
    });
    const connect = Buffer.alloc(16);
    connect.writeBigUInt64BE(0x41727101980n, 0);
    connect.writeUInt32BE(0, 8);
    tx.copy(connect, 12);
    socket.send(connect, Number(port), hostname);
  });
}

export function announce(url: string, params: AnnounceParams): Promise<AnnounceResult> {
  if (url.startsWith('udp://')) return announceUdp(url, params);
  if (/^https?:\/\//.test(url)) return announceHttp(url, params);
  return Promise.reject(new Error(`unsupported tracker ${url}`));
}
