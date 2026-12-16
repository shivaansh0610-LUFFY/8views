import { afterAll, beforeAll, beforeEach } from 'vitest';
import { migrate } from '../src/db/migrate.js';
import { pool } from '../src/db/pool.js';

// Runs around every test file (see setupFiles in vitest.config.ts).
// DATABASE_URL points at tracker_test here, never at the development database.

beforeAll(async () => {
  await migrate(pool);
});

// Each test starts from empty tables, so tests cannot depend on each other.
beforeEach(async () => {
  await pool.query(
    'TRUNCATE task_dependencies, sessions, users, tasks, clients, agencies RESTART IDENTITY CASCADE',
  );
});

afterAll(async () => {
  await pool.end();
});
