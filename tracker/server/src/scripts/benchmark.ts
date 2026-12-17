/**
 * Times the queries whose cost grows with the data, with EXPLAIN ANALYZE, on whatever data is
 * in the database (run `npm run seed` first). Prints Markdown tables.
 *
 *   npm run benchmark
 *
 * 1. The client list (Level 2), with and without its indexes.
 * 2. The overdue list (Level 4), as built and with the indexes it does not have.
 *
 * Indexes are dropped or added inside a transaction and rolled back afterwards: Postgres
 * schema changes are transactional, so nothing is lost. The table is locked meanwhile, so
 * run this on a development database only.
 */
import type pg from 'pg';
import { pool } from '../db/pool.js';
import { buildListClientsQuery } from '../repos/clients.js';
import { benchmarkOverdueList } from './benchmarkOverdue.js';
import { demoAgencyId, measureAll, RUNS, type Query } from './explain.js';

const PAGE = 21; // the service asks for page size + 1
const DEEP_ROW = 25_000;
const LEVEL_2_INDEXES = ['clients_list_idx', 'clients_name_trgm_idx'];

const db = await pool.connect();
try {
  const agencyId = await demoAgencyId(db);
  await benchmarkClientList(db, agencyId);
  await benchmarkOverdueList(db, agencyId);
} finally {
  db.release();
  await pool.end();
}

async function benchmarkClientList(db: pg.PoolClient, agencyId: number) {
  const cases = await buildCases(db, agencyId);

  await db.query('BEGIN');
  for (const index of LEVEL_2_INDEXES) await db.query(`DROP INDEX IF EXISTS ${index}`);
  const without = await measureAll(db, cases);
  await db.query('ROLLBACK');

  const withIndexes = await measureAll(db, cases);

  await printSummary(db, agencyId);
  console.log('| Query | Without indexes (ms) | With indexes (ms) | Plan with indexes |');
  console.log('|---|---:|---:|---|');
  cases.forEach(({ name }, i) => {
    console.log(
      `| ${name} | ${without[i]!.medianMs.toFixed(2)} | ${withIndexes[i]!.medianMs.toFixed(2)} | ${withIndexes[i]!.plan} |`,
    );
  });
}

async function buildCases(db: pg.PoolClient, agencyId: number) {
  const list = (options: { search?: string; after?: { sortKey: string; id: number } }) =>
    buildListClientsQuery(agencyId, { limit: PAGE, ...options });
  const deep = DEEP_ROW.toLocaleString('en');

  return [
    { name: 'First page', query: list({}) },
    { name: `Page after row ${deep}, cursor`, query: list({ after: await positionOfRow(db, agencyId, DEEP_ROW) }) },
    { name: `Page after row ${deep}, OFFSET (not used; for comparison)`, query: offsetQuery(agencyId, DEEP_ROW) },
    { name: 'Search "media" (common, spread across A to Z)', query: list({ search: 'media' }) },
    { name: 'Search "ocean" (common, all in the middle of A to Z)', query: list({ search: 'ocean' }) },
    { name: 'Search "zephyr" (rare)', query: list({ search: 'zephyr' }) },
    { name: 'Search "qqq" (no match)', query: list({ search: 'qqq' }) },
    // Worst case: trigrams need 3 letters, so a short search that matches nothing
    // must check every listed client.
    { name: 'Search "qz" (2 letters, no match)', query: list({ search: 'qz' }) },
  ];
}

/** What OFFSET pagination would run for the same page. */
function offsetQuery(agencyId: number, offset: number): Query {
  return {
    text: `SELECT id, name, status FROM clients
            WHERE agency_id = $1 AND archived_at IS NULL
            ORDER BY lower(name), id
            LIMIT $2 OFFSET $3`,
    values: [agencyId, PAGE, offset],
  };
}

async function printSummary(db: pg.PoolClient, agencyId: number) {
  const { rows } = await db.query<{ total: string; listed: string }>(
    `SELECT count(*) AS total,
            count(*) FILTER (WHERE agency_id = $1 AND archived_at IS NULL) AS listed
       FROM clients`,
    [agencyId],
  );
  const total = Number(rows[0]!.total).toLocaleString('en');
  const listed = Number(rows[0]!.listed).toLocaleString('en');
  console.log(
    `## Client list\n\n${total} clients in the table, ${listed} listed for the Demo Agency. Median of ${RUNS} runs.\n`,
  );
}

/** The cursor position of the n-th listed client, as the app would have it after paging there. */
async function positionOfRow(db: pg.PoolClient, agencyId: number, n: number) {
  const { rows } = await db.query<{ sortKey: string; id: number }>(
    `SELECT lower(name) AS "sortKey", id FROM clients
      WHERE agency_id = $1 AND archived_at IS NULL
      ORDER BY lower(name), id
      OFFSET $2 LIMIT 1`,
    [agencyId, n - 1],
  );
  if (!rows[0]) throw new Error(`Fewer than ${n} clients. Run \`npm run seed\` first.`);
  return rows[0];
}
