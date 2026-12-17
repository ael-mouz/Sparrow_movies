import type pg from 'pg';

export interface UserRow {
  id: string;
  email: string;
  username: string;
  first_name: string;
  last_name: string;
  password_hash: string | null;
  avatar_path: string | null;
  language: string;
  session_version: number;
  created_at: Date;
}

export interface NewUser {
  email: string;
  username: string;
  firstName: string;
  lastName: string;
  passwordHash: string | null;
  language?: string;
}

export type UserUpdate = Partial<{
  email: string;
  username: string;
  firstName: string;
  lastName: string;
  language: string;
  passwordHash: string | null;
  avatarPath: string | null;
}>;

const COLUMNS: Record<keyof UserUpdate, string> = {
  email: 'email',
  username: 'username',
  firstName: 'first_name',
  lastName: 'last_name',
  language: 'language',
  passwordHash: 'password_hash',
  avatarPath: 'avatar_path',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string) => UUID.test(v);

export class UsersRepo {
  constructor(private readonly db: pg.Pool) {}

  async create(u: NewUser): Promise<UserRow> {
    const { rows } = await this.db.query<UserRow>(
      `INSERT INTO users (email, username, first_name, last_name, password_hash, language)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [u.email, u.username, u.firstName, u.lastName, u.passwordHash, u.language ?? 'en'],
    );
    return rows[0]!;
  }

  async byId(id: string): Promise<UserRow | undefined> {
    if (!isUuid(id)) return undefined;
    const { rows } = await this.db.query<UserRow>('SELECT * FROM users WHERE id = $1', [id]);
    return rows[0];
  }

  async byUsername(username: string): Promise<UserRow | undefined> {
    const { rows } = await this.db.query<UserRow>('SELECT * FROM users WHERE username = $1', [username]);
    return rows[0];
  }

  async byEmail(email: string): Promise<UserRow | undefined> {
    const { rows } = await this.db.query<UserRow>('SELECT * FROM users WHERE email = $1', [email]);
    return rows[0];
  }

  async list(limit: number, offset: number): Promise<Pick<UserRow, 'id' | 'username' | 'avatar_path'>[]> {
    const { rows } = await this.db.query<Pick<UserRow, 'id' | 'username' | 'avatar_path'>>(
      'SELECT id, username, avatar_path FROM users ORDER BY username LIMIT $1 OFFSET $2',
      [limit, offset],
    );
    return rows;
  }

  async update(id: string, changes: UserUpdate): Promise<UserRow> {
    const keys = (Object.keys(changes) as (keyof UserUpdate)[]).filter((k) => changes[k] !== undefined);
    if (keys.length === 0) return (await this.byId(id))!;
    // Column names come from the fixed COLUMNS map; values are always bound parameters.
    const sets = keys.map((k, i) => `${COLUMNS[k]} = $${i + 2}`);
    if (keys.includes('passwordHash')) sets.push('session_version = session_version + 1');
    const { rows } = await this.db.query<UserRow>(
      `UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`,
      [id, ...keys.map((k) => changes[k])],
    );
    return rows[0]!;
  }

  async findByIdentity(provider: string, uid: string): Promise<UserRow | undefined> {
    const { rows } = await this.db.query<UserRow>(
      `SELECT u.* FROM oauth_identities o JOIN users u ON u.id = o.user_id
       WHERE o.provider = $1 AND o.provider_uid = $2`,
      [provider, uid],
    );
    return rows[0];
  }

  async linkIdentity(userId: string, provider: string, uid: string): Promise<void> {
    await this.db.query(
      'INSERT INTO oauth_identities (provider, provider_uid, user_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [provider, uid, userId],
    );
  }

  /** Returns `base`, or `base` plus a number, whichever is free. */
  async freeUsername(base: string): Promise<string> {
    let clean = base.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 24);
    if (clean.length < 3) clean = `user${clean}`;
    for (let n = 0; n < 1000; n++) {
      const candidate = n === 0 ? clean : `${clean}${n}`;
      if (!(await this.byUsername(candidate))) return candidate;
    }
    return `${clean}${Date.now() % 100000}`;
  }
}

/** Public view of a user: never includes the email. */
export function publicUser(u: UserRow) {
  return {
    id: u.id,
    username: u.username,
    firstName: u.first_name,
    lastName: u.last_name,
    avatarUrl: u.avatar_path ? `/api/avatars/${u.avatar_path}` : null,
    createdAt: u.created_at,
  };
}

/** What the owner sees about themselves. */
export function privateUser(u: UserRow) {
  return { ...publicUser(u), email: u.email, language: u.language, hasPassword: u.password_hash !== null };
}
