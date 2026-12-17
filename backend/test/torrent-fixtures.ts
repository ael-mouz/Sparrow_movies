import { createHash } from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import { encode, type BValue } from '../src/torrent/bencode.js';
import { handshake, message, Msg, WireParser } from '../src/torrent/peer.js';

export interface FixtureFile {
  path: string[];
  data: Buffer;
}

/** Builds a .torrent for in-memory files. */
export function makeTorrent(name: string, files: FixtureFile[], pieceLength: number, extra: Record<string, BValue> = {}) {
  const all = Buffer.concat(files.map((f) => f.data));
  const hashes: Buffer[] = [];
  for (let i = 0; i < all.length; i += pieceLength) {
    hashes.push(createHash('sha1').update(all.subarray(i, i + pieceLength)).digest());
  }
  const info: Record<string, BValue> = {
    name: Buffer.from(name),
    'piece length': pieceLength,
    pieces: Buffer.concat(hashes),
  };
  if (files.length === 1 && files[0]!.path.length === 0) info.length = all.length;
  else info.files = files.map((f) => ({ length: f.data.length, path: f.path.map((p) => Buffer.from(p)) }));
  return { torrent: encode({ info, ...extra }), all };
}

const listen = (server: net.Server | http.Server) =>
  new Promise<number>((resolve) => server.listen(0, '127.0.0.1', () => resolve((server.address() as net.AddressInfo).port)));

/**
 * A tiny seeder speaking the peer wire protocol. `pieces` limits which pieces it offers;
 * `corrupt` makes it send garbage for those pieces.
 */
export async function startSeeder(opts: {
  infoHash: Buffer;
  data: Buffer;
  pieceLength: number;
  pieces?: Set<number>;
  corrupt?: Set<number>;
}) {
  const count = Math.ceil(opts.data.length / opts.pieceLength);
  const served = { blocks: 0 };
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    const parser = new WireParser(
      (hash) => {
        if (!hash.equals(opts.infoHash)) return socket.destroy();
        socket.write(handshake(opts.infoHash, Buffer.alloc(20, 7)));
        const bits = Buffer.alloc(Math.ceil(count / 8));
        for (let i = 0; i < count; i++) if (!opts.pieces || opts.pieces.has(i)) bits[i >> 3]! |= 0x80 >> (i & 7);
        socket.write(message(Msg.Bitfield, bits));
      },
      (id, payload) => {
        if (id === Msg.Interested) socket.write(message(Msg.Unchoke));
        if (id === Msg.Request) {
          const index = payload.readUInt32BE(0);
          const begin = payload.readUInt32BE(4);
          const length = payload.readUInt32BE(8);
          const start = index * opts.pieceLength + begin;
          let block = Buffer.from(opts.data.subarray(start, start + length));
          if (opts.corrupt?.has(index)) block = Buffer.alloc(block.length, 0xff);
          const head = Buffer.alloc(8);
          head.writeUInt32BE(index, 0);
          head.writeUInt32BE(begin, 4);
          served.blocks++;
          socket.write(message(Msg.Piece, Buffer.concat([head, block])));
        }
      },
    );
    socket.on('data', (c: Buffer) => parser.push(c));
  });
  const port = await listen(server);
  return {
    port,
    served,
    close: () =>
      new Promise<void>((r) => {
        for (const s of sockets) s.destroy();
        server.close(() => r());
      }),
  };
}

/** HTTP tracker that returns the given peers in compact form. */
export async function startTracker(peers: { host: string; port: number }[]) {
  const seen: string[] = [];
  const server = http.createServer((req, res) => {
    seen.push(req.url ?? '');
    const compact = Buffer.concat(
      peers.map((p) => {
        const b = Buffer.alloc(6);
        p.host.split('.').forEach((n, i) => b.writeUInt8(Number(n), i));
        b.writeUInt16BE(p.port, 4);
        return b;
      }),
    );
    res.end(encode({ interval: 60, peers: compact }));
  });
  const port = await listen(server);
  return { url: `http://127.0.0.1:${port}/announce`, seen, close: () => new Promise<void>((r) => server.close(() => r())) };
}

/** HTTP server honoring Range requests, as a BEP 19 web seed. */
export async function startWebSeed(files: Record<string, Buffer>) {
  const server = http.createServer((req, res) => {
    const file = files[decodeURIComponent(req.url ?? '')];
    const m = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? '');
    if (!file || !m) return res.writeHead(404).end();
    const [from, to] = [Number(m[1]), Number(m[2])];
    res.writeHead(206, { 'content-range': `bytes ${from}-${to}/${file.length}` }).end(file.subarray(from, to + 1));
  });
  const port = await listen(server);
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise<void>((r) => server.close(() => r())) };
}
