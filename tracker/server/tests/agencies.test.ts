import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db/pool.js';

const app = createApp();
const REQUESTS = 8;

describe('the demo agency', () => {
  it('is created once when the first requests arrive at the same time', async () => {
    // Open the connections first, so the requests below really reach Postgres together
    // instead of one after another while each waits for a new connection.
    await Promise.all(Array.from({ length: REQUESTS }, () => pool.query('SELECT pg_sleep(0.05)')));

    // On an empty database every one of these requests finds no agency yet.
    const responses = await Promise.all(
      Array.from({ length: REQUESTS }, () => request(app).get('/api/clients')),
    );
    expect(responses.map((res) => res.status)).toEqual(Array(REQUESTS).fill(200));

    const { rows } = await pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM agencies',
    );
    expect(rows[0]!.count).toBe(1);
  });
});
