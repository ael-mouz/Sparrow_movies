import { z } from 'zod';
import { imageUrl } from '../images/proxy.js';
import { HALL, type MessageRow, type RoomRow, type TicketRow } from './repo.js';

export const roomName = z.string().trim().min(1, 'Give the room a name').max(60, 'At most 60 characters');

export const createRoom = z
  .object({
    movieId: z.uuid('Unknown movie'),
    name: roomName,
    startsAt: z.iso
      .datetime({ offset: true, message: 'Invalid date' })
      .nullish()
      .transform((v) => (v ? new Date(v) : null)),
  })
  .strict();

export const seat = z
  .object({
    row: z.number().int().min(0).max(HALL.rows - 1),
    col: z.number().int().min(0).max(HALL.cols - 1),
  })
  .strict();

export const chatBody = z.string().trim().min(1).max(500);

const avatar = (p: string | null) => (p ? `/api/avatars/${p}` : null);

/** Where playback is right now, from the host's last command. */
export function livePosition(r: Pick<RoomRow, 'position_s' | 'paused' | 'state_at'>, now = Date.now()) {
  return r.paused ? r.position_s : r.position_s + Math.max(0, (now - r.state_at.getTime()) / 1000);
}

export function ticketJson(t: TicketRow) {
  return {
    code: t.code,
    seat: t.seat_row === null || t.seat_col === null ? null : { row: t.seat_row, col: t.seat_col },
    user: { id: t.user_id, username: t.username, avatarUrl: avatar(t.avatar_path) },
  };
}

export function messageJson(m: MessageRow) {
  return {
    id: m.id,
    body: m.body,
    createdAt: m.created_at.toISOString(),
    user: { id: m.user_id, username: m.username, avatarUrl: avatar(m.avatar_path) },
  };
}

export function roomJson(r: RoomRow, viewerId: string) {
  return {
    id: r.id,
    name: r.name,
    startsAt: r.starts_at?.toISOString() ?? null,
    createdAt: r.created_at.toISOString(),
    maxGuests: r.max_guests,
    movie: { id: r.movie_id, title: r.movie_title, coverUrl: imageUrl(r.movie_cover) },
    host: { id: r.host_id, username: r.host_username },
    isHost: r.host_id === viewerId,
    // only the host hands out invitations
    inviteCode: r.host_id === viewerId ? r.invite_code : null,
    playback: { position: livePosition(r), paused: r.paused },
  };
}
