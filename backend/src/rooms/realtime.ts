import type { Server as HttpServer } from 'node:http';
import { parse as parseCookie } from 'cookie';
import { Server, type DefaultEventsMap, type Socket } from 'socket.io';
import { z } from 'zod';
import { SESSION_COOKIE, type Sessions } from '../auth/session.js';
import type { RoomsRepo } from './repo.js';
import { chatBody, livePosition, messageJson, ticketJson } from './schemas.js';

export const SOCKET_PATH = '/api/socket.io';
const MAX_CALL = 8;

const roomId = z.object({ roomId: z.uuid() });
const chatMsg = roomId.extend({ body: chatBody });
/** live reactions that float over the screen; a fixed set, so nothing free-form is broadcast */
export const REACTIONS = ['laugh', 'love', 'wow', 'scared', 'sad', 'clap'] as const;
const reaction = roomId.extend({ kind: z.enum(REACTIONS) });
const playback = roomId.extend({ position: z.number().min(0).max(24 * 3600), paused: z.boolean() });
// WebRTC offers, answers and ICE candidates are relayed as-is, within a size limit
const signal = roomId.extend({
  to: z.string().min(1).max(64),
  data: z.record(z.string(), z.unknown()).refine((d) => JSON.stringify(d).length < 64_000, 'Signal too large'),
});

type Ack = (res: { ok: true; [k: string]: unknown } | { ok: false; error: string }) => void;

interface SocketData {
  userId: string;
  username: string;
  rooms: Set<string>;
  inCall: Set<string>;
}
type RoomSocket = Socket<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>;

/** Small token bucket so one socket cannot flood a room. */
function limiter(perWindow: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (key: string) => {
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    recent.push(now);
    hits.set(key, recent);
    return recent.length <= perWindow;
  };
}

/**
 * Realtime side of watch rooms: chat, seats, synced playback and WebRTC signalling for calls.
 * Every event checks that the user still holds a ticket for the room.
 */
export class RoomHub {
  private io: Server | null = null;
  private readonly chatLimit = limiter(8, 10_000);
  private readonly signalLimit = limiter(200, 10_000);

  constructor(
    private readonly rooms: RoomsRepo,
    private readonly sessions: Sessions,
    private readonly usernameOf: (id: string) => Promise<string | undefined>,
    private readonly allowedOrigins: string[],
  ) {}

  attach(server: HttpServer) {
    const io = new Server(server, {
      path: SOCKET_PATH,
      serveClient: false,
      cors: { origin: this.allowedOrigins, credentials: true },
      maxHttpBufferSize: 100_000,
    });
    io.use(async (socket, next) => {
      const fromCookie = parseCookie(socket.handshake.headers.cookie ?? '')[SESSION_COOKIE];
      const token: unknown = socket.handshake.auth?.token;
      const userId =
        (fromCookie ? await this.sessions.verify(fromCookie) : undefined) ??
        (typeof token === 'string' ? await this.sessions.verifySocketToken(token) : undefined);
      const username = userId ? await this.usernameOf(userId) : undefined;
      if (!userId || !username) return next(new Error('unauthorized'));
      Object.assign(socket.data, { userId, username, rooms: new Set(), inCall: new Set() } satisfies SocketData);
      next();
    });
    io.on('connection', (s) => this.onConnection(s as unknown as RoomSocket));
    this.io = io;
    return io;
  }

  close() {
    void this.io?.close();
  }

  /** Validates the payload and checks membership; answers through the ack. */
  private handle<T extends { roomId: string }>(socket: RoomSocket, event: string, schema: z.ZodType<T>, fn: (p: T, ack: Ack) => Promise<void>) {
    socket.on(event, async (raw: unknown, ack?: Ack) => {
      const reply: Ack = typeof ack === 'function' ? ack : () => undefined;
      const parsed = schema.safeParse(raw);
      if (!parsed.success) return reply({ ok: false, error: 'Invalid request' });
      if (event !== 'join' && !socket.data.rooms.has(parsed.data.roomId)) return reply({ ok: false, error: 'Join the room first' });
      try {
        await fn(parsed.data, reply);
      } catch (err) {
        console.error(err);
        reply({ ok: false, error: 'Something went wrong' });
      }
    });
  }

  private onConnection(socket: RoomSocket) {
    const { userId } = socket.data;

    this.handle(socket, 'join', roomId, async ({ roomId: id }, ack) => {
      const room = await this.rooms.byId(id);
      if (!room || !(await this.rooms.ticket(id, userId))) return ack({ ok: false, error: 'Room not found' });
      socket.data.rooms.add(id);
      await socket.join(id);
      const [tickets, messages] = await Promise.all([this.rooms.tickets(id), this.rooms.messages(id)]);
      ack({
        ok: true,
        me: socket.id,
        playback: { position: livePosition(room), paused: room.paused },
        tickets: tickets.map(ticketJson),
        messages: messages.map(messageJson),
        presence: await this.presence(id),
        call: await this.callPeers(id),
      });
      this.emit(id, 'presence', await this.presence(id));
    });

    this.handle(socket, 'leave', roomId, async ({ roomId: id }, ack) => {
      await this.leave(socket, id);
      ack({ ok: true });
    });

    this.handle(socket, 'chat', chatMsg, async ({ roomId: id, body }, ack) => {
      if (!this.chatLimit(socket.id)) return ack({ ok: false, error: 'Slow down a little' });
      const msg = await this.rooms.addMessage(id, userId, body);
      this.emit(id, 'chat', messageJson(msg));
      ack({ ok: true });
    });

    let lastReaction = 0;
    this.handle(socket, 'react', reaction, async ({ roomId: id, kind }, ack) => {
      if (Date.now() - lastReaction < 250) return ack({ ok: false, error: 'Slow down a little' });
      lastReaction = Date.now();
      this.emit(id, 'react', { kind, userId, username: socket.data.username });
      ack({ ok: true });
    });

    this.handle(socket, 'playback', playback, async ({ roomId: id, position, paused }, ack) => {
      const room = await this.rooms.byId(id);
      if (room?.host_id !== userId) return ack({ ok: false, error: 'Only the host controls playback' });
      const at = await this.rooms.setPlayback(id, position, paused);
      socket.to(id).emit('playback', { position, paused, at: at.toISOString() });
      ack({ ok: true });
    });

    this.handle(socket, 'call:join', roomId, async ({ roomId: id }, ack) => {
      const peers = await this.callPeers(id);
      if (peers.length >= MAX_CALL) return ack({ ok: false, error: 'The call is full' });
      socket.data.inCall.add(id);
      // the newcomer calls everyone already in the call
      ack({ ok: true, peers });
      socket.to(id).emit('call:joined', { socketId: socket.id, userId, username: socket.data.username });
    });

    this.handle(socket, 'call:leave', roomId, async ({ roomId: id }, ack) => {
      this.leaveCall(socket, id);
      ack({ ok: true });
    });

    this.handle(socket, 'call:signal', signal, async ({ roomId: id, to, data }, ack) => {
      if (!this.signalLimit(socket.id)) return ack({ ok: false, error: 'Too many signals' });
      const target = this.io?.sockets.sockets.get(to) as RoomSocket | undefined;
      if (!target || !target.data.inCall?.has(id) || !socket.data.inCall.has(id)) return ack({ ok: false, error: 'Peer left' });
      target.emit('call:signal', { roomId: id, from: socket.id, data });
      ack({ ok: true });
    });

    socket.on('disconnect', () => {
      for (const id of socket.data.rooms) {
        this.leaveCall(socket, id);
        void this.presence(id).then((p) => this.emit(id, 'presence', p));
      }
    });
  }

  private leaveCall(socket: RoomSocket, id: string) {
    if (socket.data.inCall.delete(id)) socket.to(id).emit('call:left', { socketId: socket.id });
  }

  private async leave(socket: RoomSocket, id: string) {
    this.leaveCall(socket, id);
    socket.data.rooms.delete(id);
    await socket.leave(id);
    this.emit(id, 'presence', await this.presence(id));
  }

  private emit(id: string, event: string, payload: unknown) {
    this.io?.to(id).emit(event, payload);
  }

  private async sockets(id: string) {
    if (!this.io) return [];
    // fetchSockets gives remote handles; use the live sockets behind them (single server)
    const ids = (await this.io.in(id).fetchSockets()).map((s) => s.id);
    return ids.map((sid) => this.io!.sockets.sockets.get(sid) as RoomSocket | undefined).filter((s): s is RoomSocket => Boolean(s));
  }

  private async presence(id: string) {
    const users = new Map<string, string>();
    for (const s of await this.sockets(id)) users.set(s.data.userId, s.data.username);
    return [...users].map(([userId, username]) => ({ userId, username }));
  }

  private async callPeers(id: string) {
    return (await this.sockets(id)).filter((s) => s.data.inCall.has(id)).map((s) => ({ socketId: s.id, userId: s.data.userId, username: s.data.username }));
  }

  async seatsChanged(id: string) {
    if (!this.io) return;
    this.emit(id, 'seats', (await this.rooms.tickets(id)).map(ticketJson));
  }

  /** A revoked ticket also ends the user's live connection to the room. */
  removeUser(id: string, userId: string) {
    void this.sockets(id).then(async (list) => {
      for (const s of list.filter((x) => x.data.userId === userId)) {
        s.emit('removed', { roomId: id });
        await this.leave(s, id);
      }
    });
  }

  closeRoom(id: string) {
    this.emit(id, 'closed', { roomId: id });
    void this.sockets(id).then((list) => list.forEach((s) => void this.leave(s, id)));
  }
}
