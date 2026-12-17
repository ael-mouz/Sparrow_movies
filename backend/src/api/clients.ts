import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type pg from 'pg';

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

export interface ApiClient {
  client_id: string;
  user_id: string;
  created_at: Date;
}

/** OAuth2 client credentials owned by a user. Secrets are random 256-bit values stored hashed. */
export class ApiClientsRepo {
  constructor(private readonly db: pg.Pool) {}

  async create(userId: string): Promise<{ clientId: string; clientSecret: string }> {
    const clientId = `ht_${randomBytes(12).toString('hex')}`;
    const clientSecret = randomBytes(32).toString('base64url');
    await this.db.query('INSERT INTO api_clients (client_id, secret_hash, user_id) VALUES ($1, $2, $3)', [
      clientId,
      sha256(clientSecret),
      userId,
    ]);
    return { clientId, clientSecret };
  }

  async list(userId: string): Promise<ApiClient[]> {
    const { rows } = await this.db.query<ApiClient>(
      'SELECT client_id, user_id, created_at FROM api_clients WHERE user_id = $1 ORDER BY created_at',
      [userId],
    );
    return rows;
  }

  async remove(userId: string, clientId: string): Promise<boolean> {
    const { rowCount } = await this.db.query('DELETE FROM api_clients WHERE user_id = $1 AND client_id = $2', [userId, clientId]);
    return (rowCount ?? 0) > 0;
  }

  /** Returns the owning user id when the credentials are valid. */
  async verify(clientId: string, secret: string): Promise<string | null> {
    const { rows } = await this.db.query<{ secret_hash: string; user_id: string }>(
      'SELECT secret_hash, user_id FROM api_clients WHERE client_id = $1',
      [clientId],
    );
    const row = rows[0];
    const given = Buffer.from(sha256(secret));
    const expected = Buffer.from(row?.secret_hash ?? sha256('no-such-client'));
    return timingSafeEqual(given, expected) && row ? row.user_id : null;
  }
}
