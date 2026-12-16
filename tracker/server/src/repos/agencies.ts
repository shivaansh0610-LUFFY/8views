import type pg from 'pg';
import { pool } from '../db/pool.js';
import { withTransaction } from '../db/transaction.js';

async function findAgencyId(db: pg.Pool | pg.PoolClient, name: string): Promise<number | null> {
  const { rows } = await db.query<{ id: number }>(
    'SELECT id FROM agencies WHERE name = $1 ORDER BY id LIMIT 1',
    [name],
  );
  return rows[0]?.id ?? null;
}

/** Returns the id of the agency with this name, creating the agency if it does not exist yet. */
export async function findOrCreateAgencyByName(name: string): Promise<number> {
  const existingId = await findAgencyId(pool, name);
  if (existingId !== null) return existingId;

  // Two requests can both find no agency and both create one: on a fresh database React's
  // StrictMode sends the first page load twice. The lock makes the second request wait until
  // the first has committed, so it finds that agency instead of creating a second one.
  // Only requests that found nothing get here, so the lock is not taken on every request.
  return withTransaction(async (client) => {
    await client.query('LOCK TABLE agencies IN SHARE ROW EXCLUSIVE MODE');
    const createdMeanwhileId = await findAgencyId(client, name);
    if (createdMeanwhileId !== null) return createdMeanwhileId;

    const { rows } = await client.query<{ id: number }>(
      'INSERT INTO agencies (name) VALUES ($1) RETURNING id',
      [name],
    );
    return rows[0]!.id;
  });
}
