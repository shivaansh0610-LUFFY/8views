import type pg from 'pg';

/** Shared by the benchmark scripts: times a query with EXPLAIN ANALYZE. */

export const RUNS = 9;

export type Query = { text: string; values: unknown[] };
export type Measurement = { medianMs: number; plan: string };
type PlanNode = { 'Node Type': string; 'Index Name'?: string; Plans?: PlanNode[] };

/** Runs the query RUNS times; Postgres's own execution time, median, and the plan it chose. */
export async function measure(db: pg.PoolClient, query: Query): Promise<Measurement> {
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

export async function measureAll(db: pg.PoolClient, cases: { query: Query }[]): Promise<Measurement[]> {
  const results: Measurement[] = [];
  for (const { query } of cases) results.push(await measure(db, query));
  return results;
}

/** "Limit → Index Scan (clients_list_idx)": the plan's node types, outermost first. */
function describePlan(node: PlanNode): string {
  const label = node['Index Name'] ? `${node['Node Type']} (${node['Index Name']})` : node['Node Type'];
  const children = (node.Plans ?? []).map(describePlan);
  if (children.length === 0) return label;
  if (children.length === 1) return `${label} → ${children[0]}`;
  return `${label} → [${children.join(' + ')}]`;
}

export async function demoAgencyId(db: pg.PoolClient): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    `SELECT id FROM agencies WHERE name = 'Demo Agency' ORDER BY id LIMIT 1`,
  );
  if (!rows[0]) throw new Error('No Demo Agency found. Run `npm run seed` first.');
  return rows[0].id;
}
