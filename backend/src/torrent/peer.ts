import { EventEmitter } from 'node:events';
import net from 'node:net';
import { Bitfield } from './bitfield.js';

const PROTOCOL = Buffer.from('BitTorrent protocol');
export const BLOCK_SIZE = 16 * 1024;
const MAX_MESSAGE = BLOCK_SIZE + 1024 * 1024; // generous: a block plus a large bitfield
const CONNECT_TIMEOUT_MS = 6000;
const IDLE_TIMEOUT_MS = 60_000;

export const enum Msg {
  Choke = 0,
  Unchoke = 1,
  Interested = 2,
  NotInterested = 3,
  Have = 4,
  Bitfield = 5,
  Request = 6,
  Piece = 7,
  Cancel = 8,
}

export function handshake(infoHash: Buffer, peerId: Buffer): Buffer {
  const buf = Buffer.alloc(68);
  buf.writeUInt8(19, 0);
  PROTOCOL.copy(buf, 1);
  infoHash.copy(buf, 28);
  peerId.copy(buf, 48);
  return buf;
}

export function message(id: Msg, payload: Buffer = Buffer.alloc(0)): Buffer {
  const head = Buffer.alloc(5);
  head.writeUInt32BE(payload.length + 1, 0);
  head.writeUInt8(id, 4);
  return Buffer.concat([head, payload]);
}

export function requestPayload(index: number, begin: number, length: number): Buffer {
  const p = Buffer.alloc(12);
  p.writeUInt32BE(index, 0);
  p.writeUInt32BE(begin, 4);
  p.writeUInt32BE(length, 8);
  return p;
}

/**
 * Splits a TCP byte stream into handshake + length-prefixed messages.
 * Shared by our client and by the test seeder.
 */
export class WireParser {
  private buf: Buffer = Buffer.alloc(0);
  private handshaken = false;
  constructor(
    private readonly onHandshake: (infoHash: Buffer, peerId: Buffer) => void,
    private readonly onMessage: (id: number, payload: Buffer) => void,
  ) {}

  push(chunk: Buffer): void {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    for (;;) {
      if (!this.handshaken) {
        if (this.buf.length < 68) return;
        if (this.buf[0] !== 19 || !this.buf.subarray(1, 20).equals(PROTOCOL)) throw new Error('bad handshake');
        this.handshaken = true;
        const hs = this.buf.subarray(0, 68);
        this.buf = this.buf.subarray(68);
        this.onHandshake(Buffer.from(hs.subarray(28, 48)), Buffer.from(hs.subarray(48, 68)));
        continue;
      }
      if (this.buf.length < 4) return;
      const len = this.buf.readUInt32BE(0);
      if (len > MAX_MESSAGE) throw new Error('message too large');
      if (this.buf.length < 4 + len) return;
      const body = this.buf.subarray(4, 4 + len);
      this.buf = this.buf.subarray(4 + len);
      if (len > 0) this.onMessage(body[0]!, Buffer.from(body.subarray(1)));
    }
  }
}

export interface PeerEvents {
  ready: [];
  unchoke: [];
  choke: [];
  have: [index: number];
  bitfield: [bits: Bitfield];
  block: [index: number, begin: number, data: Buffer];
  close: [];
}

/** One outgoing connection to a peer, speaking the BitTorrent peer wire protocol (BEP 3). */
export class PeerConnection extends EventEmitter<PeerEvents> {
  choked = true;
  readonly has: Bitfield;
  /** keys "index:begin" of blocks requested from this peer and not received yet */
  readonly inflight = new Set<string>();
  private readonly socket: net.Socket;
  private closed = false;

  constructor(
    readonly addr: string,
    host: string,
    port: number,
    private readonly infoHash: Buffer,
    peerId: Buffer,
    pieceCount: number,
  ) {
    super();
    this.has = new Bitfield(pieceCount);
    this.socket = net.connect({ host, port });
    this.socket.setTimeout(CONNECT_TIMEOUT_MS);
    this.socket.once('connect', () => {
      this.socket.setTimeout(IDLE_TIMEOUT_MS);
      this.socket.write(handshake(infoHash, peerId));
    });
    const parser = new WireParser(
      (hash) => {
        if (!hash.equals(this.infoHash)) return this.close();
        this.socket.write(message(Msg.Interested));
        this.emit('ready');
      },
      (id, payload) => this.handle(id, payload),
    );
    this.socket.on('data', (chunk: Buffer) => {
      try {
        parser.push(chunk);
      } catch {
        this.close();
      }
    });
    this.socket.on('timeout', () => this.close());
    this.socket.on('error', () => this.close());
    this.socket.on('close', () => this.close());
  }

  private handle(id: number, p: Buffer): void {
    switch (id) {
      case Msg.Choke:
        this.choked = true;
        this.emit('choke'); // listeners still see what was in flight
        this.inflight.clear();
        break;
      case Msg.Unchoke:
        this.choked = false;
        this.emit('unchoke');
        break;
      case Msg.Have:
        if (p.length >= 4) {
          this.has.set(p.readUInt32BE(0));
          this.emit('have', p.readUInt32BE(0));
        }
        break;
      case Msg.Bitfield:
        p.copy(this.has.bytes, 0, 0, this.has.bytes.length);
        this.emit('bitfield', this.has);
        break;
      case Msg.Piece:
        if (p.length >= 8) {
          const index = p.readUInt32BE(0);
          const begin = p.readUInt32BE(4);
          if (this.inflight.delete(`${index}:${begin}`)) this.emit('block', index, begin, p.subarray(8));
        }
        break;
      default:
        // we don't upload, so requests, cancels and interest messages are ignored
        break;
    }
  }

  request(index: number, begin: number, length: number): void {
    this.inflight.add(`${index}:${begin}`);
    this.socket.write(message(Msg.Request, requestPayload(index, begin, length)));
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.socket.destroy();
    this.emit('close'); // listeners still see what was in flight
    this.inflight.clear();
  }

  get isClosed() {
    return this.closed;
  }
}
