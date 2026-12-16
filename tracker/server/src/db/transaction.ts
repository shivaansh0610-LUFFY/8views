import type pg from 'pg';
import { pool } from './pool.js';

/**
 * Runs `work` inside one transaction on one connection: all of its queries commit together,
 * or, if anything throws, none of them do.
 */
export async function withTransaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
