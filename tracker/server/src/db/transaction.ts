import type pg from 'pg';
import { pool } from './pool.js';

/**
 * Where a repo function sends its SQL: the pool (any free connection), or the one
 * connection of a transaction, so that the query is part of that transaction.
 */
export type Db = pg.Pool | pg.PoolClient;

/**
 * Runs `work` inside one transaction on one connection: all of its queries commit together,
 * or, if anything throws, none of them do.
 */
export function withTransaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  return runInTransaction('BEGIN', work);
}

/**
 * Runs `work`, which only reads, so that all of its queries see the database as it was when
 * the first one started (REPEATABLE READ). A total and the list it counts then always
 * agree, even if someone changes the data between the two queries.
 */
export function withReadOnlySnapshot<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  return runInTransaction('BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY', work);
}

async function runInTransaction<T>(
  begin: string,
  work: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query(begin);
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
