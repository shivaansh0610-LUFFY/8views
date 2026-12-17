import type pg from 'pg';
import { todayInUtc } from '../lib/dates.js';
import {
  buildCountOverdueQuery,
  buildOverdueClientsQuery,
  buildOverdueTasksQuery,
} from '../repos/overdue.js';
import { OVERDUE_TASKS_SHOWN_PER_CLIENT, WAITING_FOR_SHOWN_PER_TASK } from '../services/overdue.js';
import { measureAll, RUNS, type Measurement, type Query } from './explain.js';

/*
 * The overdue list (Level 4). It adds no index. These are the two that looked useful, each
 * tried inside a transaction that is rolled back, so the decision can be checked again on
 * other data.
 */
const CANDIDATE_INDEXES = [
  {
    name: 'Index on (agency_id, due_date), unfinished tasks',
    sql: `CREATE INDEX benchmark_overdue_due_idx ON tasks (agency_id, due_date) WHERE status <> 'done'`,
  },
  {
    name: 'Index on (agency_id, client_id, due_date), unfinished tasks',
    sql: `CREATE INDEX benchmark_overdue_client_idx ON tasks (agency_id, client_id, due_date) WHERE status <> 'done'`,
  },
];

const PAGE = 21; // the service asks for page size + 1
const DEEP_CLIENT = 5_000;

export async function benchmarkOverdueList(db: pg.PoolClient, agencyId: number): Promise<void> {
  const today = todayInUtc();
  const cases = await buildCases(db, agencyId, today);

  const asBuilt = await measureAll(db, cases);
  const withCandidates: Measurement[][] = [];
  for (const index of CANDIDATE_INDEXES) {
    await db.query('BEGIN');
    await db.query(index.sql);
    await db.query('ANALYZE tasks');
    withCandidates.push(await measureAll(db, cases));
    await db.query('ROLLBACK');
  }

  await printSummary(db, agencyId, today);
  const header = ['Query', 'As built (ms)', ...CANDIDATE_INDEXES.map((index) => `${index.name} (ms)`), 'Plan as built'];
  console.log(`| ${header.join(' | ')} |`);
  console.log(`|---|${header.slice(1, -1).map(() => '---:').join('|')}|---|`);
  cases.forEach(({ name }, i) => {
    const times = [asBuilt[i]!, ...withCandidates.map((results) => results[i]!)].map((m) =>
      m.medianMs.toFixed(2),
    );
    console.log(`| ${name} | ${times.join(' | ')} | ${asBuilt[i]!.plan} |`);
  });
}

async function buildCases(db: pg.PoolClient, agencyId: number, today: string) {
  // The worst case: a year from now, every unfinished task is overdue.
  const yearAhead = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
  const firstPage = (await db.query<{ id: number }>(buildOverdueClientsQuery(agencyId, { today, limit: PAGE })))
    .rows.slice(0, PAGE - 1);
  const deep = DEEP_CLIENT.toLocaleString('en');

  const cases: { name: string; query: Query }[] = [
    { name: 'Totals (overdue tasks and clients)', query: buildCountOverdueQuery(agencyId, today) },
    { name: 'First page of clients', query: buildOverdueClientsQuery(agencyId, { today, limit: PAGE }) },
    {
      name: `Page after client ${deep}, cursor`,
      query: buildOverdueClientsQuery(agencyId, {
        today,
        limit: PAGE,
        after: await positionOfClient(db, agencyId, today, DEEP_CLIENT),
      }),
    },
    {
      name: `Tasks of the first page's ${firstPage.length} clients`,
      query: buildOverdueTasksQuery(agencyId, today, firstPage.map((row) => row.id), {
        perClient: OVERDUE_TASKS_SHOWN_PER_CLIENT,
        waitingForPerTask: WAITING_FOR_SHOWN_PER_TASK,
      }),
    },
    { name: 'Worst case, totals: every unfinished task overdue', query: buildCountOverdueQuery(agencyId, yearAhead) },
    {
      name: 'Worst case, first page of clients',
      query: buildOverdueClientsQuery(agencyId, { today: yearAhead, limit: PAGE }),
    },
  ];
  return cases;
}

/** The cursor position of the n-th client in the overdue list, as the app would have it. */
async function positionOfClient(db: pg.PoolClient, agencyId: number, today: string, n: number) {
  const { rows } = await db.query<{ oldestDueDate: string; overdueCount: number; sortKey: string; id: number }>(
    buildOverdueClientsQuery(agencyId, { today, limit: n }),
  );
  if (rows.length < n) throw new Error(`Fewer than ${n} clients with overdue tasks. Run \`npm run seed\` first.`);
  return rows.at(-1)!;
}

async function printSummary(db: pg.PoolClient, agencyId: number, today: string) {
  const { rows } = await db.query<{ tasks: number; unfinished: number; overdue: number; clients: number }>(
    `SELECT count(*)::int AS tasks,
            count(*) FILTER (WHERE status <> 'done')::int AS unfinished,
            count(*) FILTER (WHERE status <> 'done' AND due_date < $2)::int AS overdue,
            count(DISTINCT client_id) FILTER (WHERE status <> 'done' AND due_date < $2)::int AS clients
       FROM tasks WHERE agency_id = $1`,
    [agencyId, today],
  );
  const { tasks, unfinished, overdue, clients } = rows[0]!;
  const n = (value: number) => value.toLocaleString('en');
  console.log(
    `\n## Overdue list\n\nToday is ${today}. The Demo Agency has ${n(tasks)} tasks, ${n(unfinished)} unfinished; ` +
      `${n(overdue)} overdue, across ${n(clients)} clients. Median of ${RUNS} runs.\n`,
  );
}
