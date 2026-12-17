import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth, type Sessions } from '../auth/session.js';
import { HttpError } from '../http/errors.js';
import type { MoviesRepo } from '../movies/repo.js';
import { isUuid } from '../users/repo.js';
import type { RoomHub } from './realtime.js';
import { SeatTakenError, type RoomsRepo } from './repo.js';
import { createRoom, messageJson, roomJson, seat, ticketJson } from './schemas.js';

export interface RoomDeps {
  rooms: RoomsRepo;
  movies: MoviesRepo;
  sessions: Sessions;
  hub: RoomHub;
}

export function roomRoutes({ rooms, movies, sessions, hub }: RoomDeps) {
  const r = Router();
  r.use(['/rooms', '/invites'], requireAuth);

  const createLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false });

  /** The room, if the user holds a ticket for it. Anyone else gets the same 404. */
  const roomFor = async (id: string, userId: string) => {
    const room = await rooms.byId(id);
    if (!room || !(await rooms.ticket(room.id, userId))) throw new HttpError(404, 'Room not found');
    return room;
  };
  const hostOnly = async (id: string, userId: string) => {
    const room = await roomFor(id, userId);
    if (room.host_id !== userId) throw new HttpError(403, 'Only the host can do that');
    return room;
  };

  r.get('/rooms', async (req, res) => {
    res.json({ rooms: (await rooms.forUser(req.userId!)).map((x) => roomJson(x, req.userId!)) });
  });

  r.post('/rooms', createLimit, async (req, res) => {
    const body = createRoom.parse(req.body);
    const movie = await movies.byId(body.movieId);
    if (!movie) throw new HttpError(404, 'Movie not found');
    if (!movie.torrent_url) throw new HttpError(422, 'Only the trailer of this film is available, so it cannot be screened in a room');
    const room = await rooms.create(req.userId!, body.movieId, body.name, body.startsAt);
    res.status(201).location(`/api/rooms/${room.id}`).json(roomJson(room, req.userId!));
  });

  r.get('/rooms/socket-token', async (req, res) => {
    res.json({ token: await sessions.socketToken(req.userId!) });
  });

  r.get('/rooms/:id', async (req, res) => {
    const room = await roomFor(String(req.params.id), req.userId!);
    const tickets = await rooms.tickets(room.id);
    res.json({
      ...roomJson(room, req.userId!),
      tickets: tickets.map(ticketJson),
      myTicket: ticketJson(tickets.find((t) => t.user_id === req.userId)!),
    });
  });

  r.delete('/rooms/:id', async (req, res) => {
    const room = await hostOnly(String(req.params.id), req.userId!);
    await rooms.delete(room.id);
    hub.closeRoom(room.id);
    res.status(204).end();
  });

  r.post('/rooms/:id/invite', async (req, res) => {
    const room = await hostOnly(String(req.params.id), req.userId!);
    res.json({ inviteCode: await rooms.newInvite(room.id) });
  });

  r.put('/rooms/:id/seat', async (req, res) => {
    const room = await roomFor(String(req.params.id), req.userId!);
    const { row, col } = seat.parse(req.body);
    try {
      const ticket = await rooms.takeSeat(room.id, req.userId!, row, col);
      await hub.seatsChanged(room.id);
      res.json(ticketJson(ticket));
    } catch (err) {
      if (err instanceof SeatTakenError) throw new HttpError(409, 'Someone already sits there');
      throw err;
    }
  });

  /** The host removes a guest, or a guest leaves. */
  r.delete('/rooms/:id/tickets/:userId', async (req, res) => {
    const room = await roomFor(String(req.params.id), req.userId!);
    const target = String(req.params.userId);
    if (!isUuid(target)) throw new HttpError(404, 'Ticket not found');
    if (target === room.host_id) throw new HttpError(400, 'The host cannot leave their own room; delete it instead');
    if (target !== req.userId && room.host_id !== req.userId) throw new HttpError(403, 'Only the host can do that');
    await rooms.revokeTicket(room.id, target);
    hub.removeUser(room.id, target);
    await hub.seatsChanged(room.id);
    res.status(204).end();
  });

  r.get('/rooms/:id/messages', async (req, res) => {
    const room = await roomFor(String(req.params.id), req.userId!);
    res.json({ messages: (await rooms.messages(room.id)).map(messageJson) });
  });

  const inviteCode = z.string().regex(/^[\w-]{8,32}$/);
  const byInvite = async (raw: string) => {
    const parsed = inviteCode.safeParse(raw);
    const room = parsed.success ? await rooms.byInvite(parsed.data) : undefined;
    if (!room) throw new HttpError(404, 'This invitation is not valid anymore');
    return room;
  };

  /** What the join page shows before the user accepts. */
  r.get('/invites/:code', async (req, res) => {
    const room = await byInvite(String(req.params.code));
    const tickets = await rooms.tickets(room.id);
    const { inviteCode: _hidden, ...preview } = roomJson(room, req.userId!);
    res.json({
      ...preview,
      guests: tickets.length - 1,
      full: tickets.length - 1 >= room.max_guests,
      joined: tickets.some((t) => t.user_id === req.userId),
    });
  });

  r.post('/invites/:code', async (req, res) => {
    const room = await byInvite(String(req.params.code));
    const ticket = await rooms.issueTicket(room, req.userId!);
    if (!ticket) throw new HttpError(409, 'This room is full');
    await hub.seatsChanged(room.id);
    res.json({ roomId: room.id, ticket: ticketJson(ticket) });
  });

  return r;
}
