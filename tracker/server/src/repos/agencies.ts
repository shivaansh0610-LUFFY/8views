import { pool } from '../db/pool.js';

/** Returns the id of the agency with this name, creating the agency if it does not exist yet. */
export async function findOrCreateAgencyByName(name: string): Promise<number> {
  const existing = await pool.query<{ id: number }>(
    'SELECT id FROM agencies WHERE name = $1 ORDER BY id LIMIT 1',
    [name],
  );
  if (existing.rows[0]) return existing.rows[0].id;

  const created = await pool.query<{ id: number }>(
    'INSERT INTO agencies (name) VALUES ($1) RETURNING id',
    [name],
  );
  return created.rows[0]!.id;
}
