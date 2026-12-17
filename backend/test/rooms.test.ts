import type { AddressInfo } from 'node:net';
import { createServer, type Server } from 'node:http';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SOCKET_PATH } from '../src/rooms/realtime.js';
import { browser, newUser, ORIGIN, TEST_DB, testApp } from './helpers.js';

type T = Awaited<ReturnType<typeof testApp>>;
type Ack = { ok: boolean; error?: string; [k: string]: unknown };

describe.skipIf(!TEST_DB)('watch rooms', () => {
  let t: T;
  let server: Server;
  let url: string;
  let movieId: string;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    t = await testApp();
    server = createServer(t.app);
    t.hub.attach(server);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const { rows } = await t.db.query<{ id: string }>(
      `INSERT INTO movies (source, source_id, title, year, torrent_url) VALUES ('archive', 'room-film', 'Room Film', 1950, 'https://archive.org/download/room-film/room-film_archive.torrent') RETURNING id`,
    );
    movieId = rows[0]!.id;
  });
  afterAll(async () => {
    sockets.forEach((s) => s.close());
    await new Promise((r) => server.close(r));
    await t.close();
  });

  const member = async () => {
    const b = browser(t.app);
    const u = newUser();
    const res = await b.post('/api/auth/register').send(u);
    return { b, id: res.body.id as string, username: u.username, cookie: String(res.headers['set-cookie']?.[0]).split(';')[0]! };
  };
  const socketFor = (opts: { cookie?: string; token?: string }) =>
    new Promise<Socket>((resolve, reject) => {
      const s = connect(url, {
        path: SOCKET_PATH,
        transports: ['websocket'],
        extraHeaders: { ...(opts.cookie ? { Cookie: opts.cookie } : {}), Origin: ORIGIN },
        auth: opts.token ? { token: opts.token } : {},
        reconnection: false,
      });
      sockets.push(s);
      s.once('connect', () => resolve(s));
      s.once('connect_error', reject);
    });
  const emit = (s: Socket, ev: string, payload: unknown) => s.timeout(3000).emitWithAck(ev, payload) as Promise<Ack>;
  const next = <X>(s: Socket, ev: string) => new Promise<X>((r) => s.once(ev, r));

  it('creates a room, invites a guest, and keeps strangers out', async () => {
    const host = await member();
    const guest = await member();
    const stranger = await member();

    const bad = await host.b.post('/api/rooms').send({ movieId, name: '' });
    expect(bad.status).toBe(400);
    const created = await host.b.post('/api/rooms').send({ movieId, name: 'Friday night' });
    expect(created.status).toBe(201);
    expect(created.headers.location).toBe(`/api/rooms/${created.body.id}`);
    expect(created.body).toMatchObject({ isHost: true, name: 'Friday night', movie: { title: 'Room Film' } });
    const room = created.body.id as string;
    const invite = created.body.inviteCode as string;
    expect(invite).toMatch(/^[\w-]{16}$/);

    expect((await stranger.b.get(`/api/rooms/${room}`)).status).toBe(404);
    expect((await stranger.b.get('/api/invites/not-a-real-code')).status).toBe(404);

    const preview = await guest.b.get(`/api/invites/${invite}`);
    expect(preview.body).toMatchObject({ name: 'Friday night', guests: 0, full: false, joined: false });
    expect(preview.body.inviteCode).toBeUndefined();
    const joined = await guest.b.post(`/api/invites/${invite}`);
    expect(joined.body.roomId).toBe(room);
    expect(joined.body.ticket.seat).toBeNull();

    const seen = await guest.b.get(`/api/rooms/${room}`);
    expect(seen.body.isHost).toBe(false);
    expect(seen.body.inviteCode).toBeNull();
    expect(seen.body.tickets).toHaveLength(2);

    // seats: the host already sits in E6
    expect((await guest.b.put(`/api/rooms/${room}/seat`).send({ row: 4, col: 5 })).status).toBe(409);
    expect((await guest.b.put(`/api/rooms/${room}/seat`).send({ row: 99, col: 0 })).status).toBe(400);
    const seated = await guest.b.put(`/api/rooms/${room}/seat`).send({ row: 2, col: 3 });
    expect(seated.body.seat).toEqual({ row: 2, col: 3 });

    // a new invite code makes the old one useless
    const fresh = await host.b.post(`/api/rooms/${room}/invite`);
    expect(fresh.body.inviteCode).not.toBe(invite);
    expect((await stranger.b.post(`/api/invites/${invite}`)).status).toBe(404);
    expect((await guest.b.post(`/api/rooms/${room}/invite`)).status).toBe(403);
    expect((await guest.b.delete(`/api/rooms/${room}`)).status).toBe(403);

    const mine = await guest.b.get('/api/rooms');
    expect(mine.body.rooms.map((r: { id: string }) => r.id)).toContain(room);
  });

  it('syncs chat, seats and playback, and relays call signals', async () => {
    const host = await member();
    const guest = await member();
    const room = (await host.b.post('/api/rooms').send({ movieId, name: 'Sync test' })).body;
    await guest.b.post(`/api/invites/${room.inviteCode}`);

    await expect(socketFor({})).rejects.toThrow(/unauthorized/);
    const hs = await socketFor({ cookie: host.cookie });
    // the guest uses the cross-origin token instead of the cookie
    const token = (await guest.b.get('/api/rooms/socket-token')).body.token as string;
    const gs = await socketFor({ token });

    expect((await emit(gs, 'chat', { roomId: room.id, body: 'hi' })).ok).toBe(false);
    const hj = await emit(hs, 'join', { roomId: room.id });
    expect(hj).toMatchObject({ ok: true, playback: { position: 0, paused: true } });
    const gj = await emit(gs, 'join', { roomId: room.id });
    expect(gj.ok).toBe(true);

    const chat = next<{ body: string; user: { username: string } }>(hs, 'chat');
    expect((await emit(gs, 'chat', { roomId: room.id, body: '<b>popcorn?</b>' })).ok).toBe(true);
    expect(await chat).toMatchObject({ body: '<b>popcorn?</b>', user: { username: guest.username } });
    expect((await emit(gs, 'chat', { roomId: room.id, body: ' ' })).ok).toBe(false);

    const sync = next<{ position: number; paused: boolean }>(gs, 'playback');
    expect((await emit(gs, 'playback', { roomId: room.id, position: 10, paused: false })).ok).toBe(false);
    expect((await emit(hs, 'playback', { roomId: room.id, position: 42, paused: false })).ok).toBe(true);
    expect(await sync).toMatchObject({ position: 42, paused: false });
    const later = await guest.b.get(`/api/rooms/${room.id}`);
    expect(later.body.playback.position).toBeGreaterThanOrEqual(42);

    const seats = next<{ seat: unknown }[]>(hs, 'seats');
    await guest.b.put(`/api/rooms/${room.id}/seat`).send({ row: 0, col: 0 });
    expect((await seats).some((x) => JSON.stringify(x.seat) === '{"row":0,"col":0}')).toBe(true);

    // call: host joins first, guest joins and signals the host
    expect(await emit(hs, 'call:join', { roomId: room.id })).toMatchObject({ ok: true, peers: [] });
    const joinedEv = next<{ socketId: string }>(hs, 'call:joined');
    const gc = await emit(gs, 'call:join', { roomId: room.id });
    expect(gc.peers).toEqual([{ socketId: hs.id, userId: host.id, username: host.username }]);
    expect((await joinedEv).socketId).toBe(gs.id);
    const sig = next<{ from: string; data: { type: string } }>(hs, 'call:signal');
    expect((await emit(gs, 'call:signal', { roomId: room.id, to: hs.id, data: { type: 'offer', sdp: 'x' } })).ok).toBe(true);
    expect(await sig).toEqual({ roomId: room.id, from: gs.id, data: { type: 'offer', sdp: 'x' } });

    // the host removes the guest: their socket is told and loses access
    const removed = next(gs, 'removed');
    expect((await host.b.delete(`/api/rooms/${room.id}/tickets/${guest.id}`)).status).toBe(204);
    await removed;
    expect((await emit(gs, 'chat', { roomId: room.id, body: 'still here?' })).ok).toBe(false);
    expect((await emit(gs, 'join', { roomId: room.id })).ok).toBe(false);

    const closed = next(hs, 'closed');
    expect((await host.b.delete(`/api/rooms/${room.id}`)).status).toBe(204);
    await closed;
    expect((await host.b.get(`/api/rooms/${room.id}`)).status).toBe(404);
  });
});
