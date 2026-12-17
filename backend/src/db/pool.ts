import pg from 'pg';

let pool: pg.Pool | undefined;

export function getPool(databaseUrl: string): pg.Pool {
  pool ??= new pg.Pool({ connectionString: databaseUrl, max: 10 });
  return pool;
}

export async function closePool(): Promise<void> {
  await pool?.end();
  pool = undefined;
}
