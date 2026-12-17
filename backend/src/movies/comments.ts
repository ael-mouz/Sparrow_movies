import type pg from 'pg';
import { z } from 'zod';
import { isUuid } from '../users/repo.js';

export const commentBody = z.string().trim().min(1, 'Write something').max(1000, 'At most 1000 characters');

export interface CommentRow {
  id: string;
  movie_id: string;
  user_id: string;
  body: string;
  created_at: Date;
  updated_at: Date;
  username: string;
  avatar_path: string | null;
}

const SELECT = `SELECT c.*, u.username, u.avatar_path FROM comments c JOIN users u ON u.id = c.user_id`;

export class CommentsRepo {
  constructor(private readonly db: pg.Pool) {}

  async forMovie(movieId: string, limit = 100): Promise<CommentRow[]> {
    const { rows } = await this.db.query<CommentRow>(`${SELECT} WHERE c.movie_id = $1 ORDER BY c.created_at DESC LIMIT $2`, [movieId, limit]);
    return rows;
  }

  async latest(limit: number, offset = 0): Promise<CommentRow[]> {
    const { rows } = await this.db.query<CommentRow>(`${SELECT} ORDER BY c.created_at DESC LIMIT $1 OFFSET $2`, [limit, offset]);
    return rows;
  }

  async byId(id: string): Promise<CommentRow | undefined> {
    if (!isUuid(id)) return undefined;
    const { rows } = await this.db.query<CommentRow>(`${SELECT} WHERE c.id = $1`, [id]);
    return rows[0];
  }

  async create(movieId: string, userId: string, body: string): Promise<CommentRow> {
    const { rows } = await this.db.query<{ id: string }>(
      'INSERT INTO comments (movie_id, user_id, body) VALUES ($1, $2, $3) RETURNING id',
      [movieId, userId, body],
    );
    return (await this.byId(rows[0]!.id))!;
  }

  async update(id: string, body: string): Promise<CommentRow> {
    await this.db.query('UPDATE comments SET body = $2, updated_at = now() WHERE id = $1', [id, body]);
    return (await this.byId(id))!;
  }

  async delete(id: string): Promise<void> {
    await this.db.query('DELETE FROM comments WHERE id = $1', [id]);
  }
}

export function commentJson(c: CommentRow) {
  return {
    id: c.id,
    movieId: c.movie_id,
    body: c.body,
    createdAt: c.created_at,
    updatedAt: c.updated_at,
    author: { id: c.user_id, username: c.username, avatarUrl: c.avatar_path ? `/api/avatars/${c.avatar_path}` : null },
  };
}
