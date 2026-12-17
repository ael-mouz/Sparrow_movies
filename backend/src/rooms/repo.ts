import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import { isUuid } from '../users/repo.js';

/** Must match the hall drawn by the web app (frontend/src/components/cinema/seats.ts). */
export const HALL = { rows: 8, cols: 12 } as const;

export interface RoomRow {
  id: string;
  host_id: string;
  movie_id: string;
  name: string;
  starts_at: Date | null;
  invite_code: string;
  max_guests: number;
  position_s: number;
  paused: boolean;
  state_at: Date;
  created_at: Date;
  movie_title: string;
  movie_cover: string | null;
  host_username: string;
}

export interface TicketRow {
  room_id: string;
  user_id: string;
  code: string;
  seat_row: number | null;
  seat_col: number | null;
  created_at: Date;
  username: string;
  avatar_path: string | null;
}

export interface MessageRow {
  id: string;
  room_id: string;
  user_id: string;
  body: string;
  created_at: Date;
  username: string;
  avatar_path: string | null;
}

const ROOM = `SELECT r.*, m.title AS movie_title, m.cover_url AS movie_cover, u.username AS host_username
  FROM rooms r JOIN movies m ON m.id = r.movie_id JOIN users u ON u.id = r.host_id`;
const TICKET = `SELECT t.*, u.username, u.avatar_path FROM room_tickets t JOIN users u ON u.id = t.user_id`;
const MESSAGE = `SELECT x.*, u.username, u.avatar_path FROM room_messages x JOIN users u ON u.id = x.user_id`;

const code = (bytes: number) => randomBytes(bytes).toString('base64url');

export class SeatTakenError extends Error {}

export class RoomsRepo {
  constructor(private readonly db: pg.Pool) {}

  async create(hostId: string, movieId: string, name: string, startsAt: Date | null): Promise<RoomRow> {
    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO rooms (host_id, movie_id, name, starts_at, invite_code) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [hostId, movieId, name, startsAt, code(12)],
      );
      const id = rows[0]!.id;
      // the host sits in the middle of the hall
      await client.query(`INSERT INTO room_tickets (room_id, user_id, code, seat_row, seat_col) VALUES ($1, $2, $3, $4, $5)`, [
        id,
        hostId,
        code(9),
        Math.floor(HALL.rows / 2),
        Math.floor(HALL.cols / 2) - 1,
      ]);
      await client.query('COMMIT');
      return (await this.byId(id))!;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async byId(id: string): Promise<RoomRow | undefined> {
    if (!isUuid(id)) return undefined;
    const { rows } = await this.db.query<RoomRow>(`${ROOM} WHERE r.id = $1`, [id]);
    return rows[0];
  }

  async byInvite(inviteCode: string): Promise<RoomRow | undefined> {
    const { rows } = await this.db.query<RoomRow>(`${ROOM} WHERE r.invite_code = $1`, [inviteCode]);
    return rows[0];
  }

  /** Rooms the user hosts or holds a ticket for, newest first. */
  async forUser(userId: string): Promise<RoomRow[]> {
    const { rows } = await this.db.query<RoomRow>(
      `${ROOM} WHERE r.id IN (SELECT room_id FROM room_tickets WHERE user_id = $1) ORDER BY r.created_at DESC LIMIT 100`,
      [userId],
    );
    return rows;
  }

  async delete(id: string) {
    await this.db.query('DELETE FROM rooms WHERE id = $1', [id]);
  }

  async newInvite(id: string): Promise<string> {
    const invite = code(12);
    await this.db.query('UPDATE rooms SET invite_code = $2 WHERE id = $1', [id, invite]);
    return invite;
  }

  async setPlayback(id: string, positionS: number, paused: boolean): Promise<Date> {
    const { rows } = await this.db.query<{ state_at: Date }>(
      'UPDATE rooms SET position_s = $2, paused = $3, state_at = now() WHERE id = $1 RETURNING state_at',
      [id, positionS, paused],
    );
    return rows[0]!.state_at;
  }

  async tickets(roomId: string): Promise<TicketRow[]> {
    const { rows } = await this.db.query<TicketRow>(`${TICKET} WHERE t.room_id = $1 ORDER BY t.created_at`, [roomId]);
    return rows;
  }

  async ticket(roomId: string, userId: string): Promise<TicketRow | undefined> {
    if (!isUuid(roomId)) return undefined;
    const { rows } = await this.db.query<TicketRow>(`${TICKET} WHERE t.room_id = $1 AND t.user_id = $2`, [roomId, userId]);
    return rows[0];
  }

  /** Gives the user a ticket (idempotent). Returns undefined when the room is full. */
  async issueTicket(room: RoomRow, userId: string): Promise<TicketRow | undefined> {
    const existing = await this.ticket(room.id, userId);
    if (existing) return existing;
    await this.db.query(
      `INSERT INTO room_tickets (room_id, user_id, code)
       SELECT $1, $2, $3 WHERE (SELECT count(*) FROM room_tickets WHERE room_id = $1) < $4 + 1
       ON CONFLICT (room_id, user_id) DO NOTHING`,
      [room.id, userId, code(9), room.max_guests],
    );
    return this.ticket(room.id, userId);
  }

  async revokeTicket(roomId: string, userId: string) {
    await this.db.query('DELETE FROM room_tickets WHERE room_id = $1 AND user_id = $2', [roomId, userId]);
  }

  /** Moves the user to a free seat. Throws SeatTakenError when someone else sits there. */
  async takeSeat(roomId: string, userId: string, row: number, col: number): Promise<TicketRow> {
    try {
      const { rowCount } = await this.db.query('UPDATE room_tickets SET seat_row = $3, seat_col = $4 WHERE room_id = $1 AND user_id = $2', [
        roomId,
        userId,
        row,
        col,
      ]);
      if (!rowCount) throw new Error('no ticket');
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new SeatTakenError('Seat taken', { cause: err });
      throw err;
    }
    return (await this.ticket(roomId, userId))!;
  }

  async messages(roomId: string, limit = 100): Promise<MessageRow[]> {
    const { rows } = await this.db.query<MessageRow>(`${MESSAGE} WHERE x.room_id = $1 ORDER BY x.created_at DESC LIMIT $2`, [roomId, limit]);
    return rows.reverse();
  }

  async addMessage(roomId: string, userId: string, body: string): Promise<MessageRow> {
    const { rows } = await this.db.query<{ id: string }>('INSERT INTO room_messages (room_id, user_id, body) VALUES ($1, $2, $3) RETURNING id', [
      roomId,
      userId,
      body,
    ]);
    const { rows: full } = await this.db.query<MessageRow>(`${MESSAGE} WHERE x.id = $1`, [rows[0]!.id]);
    return full[0]!;
  }
}
