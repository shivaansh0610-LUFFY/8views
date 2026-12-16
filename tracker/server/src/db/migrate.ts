import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';

// Works from both src/db (tsx) and dist/db (compiled): both are two levels below the package root.
const MIGRATIONS_DIR = fileURLToPath(new URL('../../migrations/', import.meta.url));

// Any fixed number: it only has to be the same in every process that runs migrations.
const MIGRATION_LOCK_ID = 8_101_001;

/**
 * Applies every .sql file in migrations/ that has not been applied yet, in file-name order.
 * Each file runs in its own transaction, so a failing migration leaves the database unchanged.
 * Returns the names of the files applied in this run.
 *
 * Safe to start twice at once (say, two copies of the API starting together): without the
 * lock both would see a migration as not applied, both would run it, and the second would
 * fail. With it, the second waits for the first to finish and then finds nothing left to do.
 */
export async function migrate(pool: pg.Pool): Promise<string[]> {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_ID]);
    const appliedNow = await applyPendingMigrations(client);
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_ID]);
    client.release();
    return appliedNow;
  } catch (err) {
    // Close this connection instead of returning it to the pool: that also drops the lock.
    client.release(true);
    throw err;
  }
}

async function applyPendingMigrations(client: pg.PoolClient): Promise<string[]> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);

  const { rows } = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
  const alreadyApplied = new Set(rows.map((row) => row.name));

  const files = (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith('.sql')).sort();
  const appliedNow: string[] = [];

  for (const file of files) {
    if (alreadyApplied.has(file)) continue;

    const sql = await readFile(MIGRATIONS_DIR + file, 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
    }
    appliedNow.push(file);
  }

  return appliedNow;
}
