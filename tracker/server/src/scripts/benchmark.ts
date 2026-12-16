/**
 * Times the client-list query with EXPLAIN ANALYZE, with and without the Level 2 indexes,
 * on whatever data is in the database (run `npm run seed` first). Prints a Markdown table.
 *
 *   npm run benchmark
 *
 * "Without indexes" drops them inside a transaction and rolls back afterwards: Postgres
 * schema changes are transactional, so nothing is lost. The table is locked meanwhile,
 * so run this on a development database only.
 */
import type pg from 'pg';
import { pool } from '../db/pool.js';
import { buildListClientsQuery } from '../repos/clients.js';

const RUNS = 9;
const PAGE = 21; // the service asks for page size + 1
const DEEP_ROW = 25_000;
const LEVEL_2_INDEXES = ['clients_list_idx', 'clients_name_trgm_idx'];

type Query = { text: string; values: unknown[] };
type PlanNode = { 'Node Type': string; 'Index Name'?: string; Plans?: PlanNode[] };
type Measurement = { medianMs: number; plan: string };

const db = await pool.connect();
try {
  const agencyId = await demoAgencyId(db);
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
} finally {
  db.release();
  await pool.end();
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

async function measureAll(db: pg.PoolClient, cases: { query: Query }[]): Promise<Measurement[]> {
  const results: Measurement[] = [];
  for (const { query } of cases) results.push(await measure(db, query));
  return results;
}

async function measure(db: pg.PoolClient, query: Query): Promise<Measurement> {
  const times: number[] = [];
  let plan = '';
  for (let run = 0; run < RUNS; run++) {
    const { rows } = await db.query<{ 'QUERY PLAN': [{ Plan: PlanNode; 'Execution Time': number }] }>({
      text: `EXPLAIN (ANALYZE, FORMAT JSON) ${query.text}`,
      values: query.values,
    });
    const result = rows[0]!['QUERY PLAN'][0];
    times.push(result['Execution Time']);
    plan = describePlan(result.Plan);
  }
  times.sort((a, b) => a - b);
  return { medianMs: times[Math.floor(times.length / 2)]!, plan };
}

/** "Limit → Index Scan (clients_list_idx)": the plan's node types, outermost first. */
function describePlan(node: PlanNode): string {
  const label = node['Index Name'] ? `${node['Node Type']} (${node['Index Name']})` : node['Node Type'];
  const children = (node.Plans ?? []).map(describePlan);
  if (children.length === 0) return label;
  if (children.length === 1) return `${label} → ${children[0]}`;
  return `${label} → [${children.join(' + ')}]`;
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
  console.log(`${total} clients in the table, ${listed} listed for the Demo Agency. Median of ${RUNS} runs.\n`);
}

async function demoAgencyId(db: pg.PoolClient): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    `SELECT id FROM agencies WHERE name = 'Demo Agency' ORDER BY id LIMIT 1`,
  );
  if (!rows[0]) throw new Error('No Demo Agency found. Run `npm run seed` first.');
  return rows[0].id;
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
