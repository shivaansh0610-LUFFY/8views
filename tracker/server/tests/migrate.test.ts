import { readdir } from 'node:fs/promises';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { config } from '../src/config.js';
import { pool } from '../src/db/pool.js';
import { migrate } from '../src/db/migrate.js';

// A separate, empty schema, so this test migrates from scratch without touching the tables
// the other tests use. `public` stays on the path for the pg_trgm operators.
const SCHEMA = 'migrate_test';

describe('migrate', () => {
  it('applies each migration once when two processes migrate at the same time', async () => {
    const allMigrations = (await readdir(new URL('../migrations/', import.meta.url)))
      .filter((file) => file.endsWith('.sql'))
      .sort();

    await pool.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await pool.query(`CREATE SCHEMA ${SCHEMA}`);
    const emptyDatabase = new pg.Pool({
      connectionString: config.databaseUrl,
      options: `-c search_path=${SCHEMA},public`,
    });

    try {
      const [first, second] = await Promise.all([migrate(emptyDatabase), migrate(emptyDatabase)]);

      // Between them they applied every migration, and neither failed.
      expect([...first, ...second].sort()).toEqual(allMigrations);
      const { rows } = await emptyDatabase.query<{ name: string }>(
        'SELECT name FROM schema_migrations ORDER BY name',
      );
      expect(rows.map((row) => row.name)).toEqual(allMigrations);
    } finally {
      await emptyDatabase.end();
      await pool.query(`DROP SCHEMA ${SCHEMA} CASCADE`);
    }
  });
});
