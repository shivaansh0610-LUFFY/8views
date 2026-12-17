import type { Db } from '../db/transaction.js';
import type { OverdueCursor } from '../lib/cursor.js';
import type { ClientStatus } from '../schemas/clients.js';
import type { TaskStatus } from '../schemas/tasks.js';

/*
 * Overdue, in SQL: the task is not done and was due before today. A task due today is not
 * overdue yet. Tasks of archived clients are hidden, like the clients themselves.
 *
 * Every query below uses this, with $1 = the agency id and $2 = today ('YYYY-MM-DD').
 * Today is a parameter, never Postgres's current_date: it is the day of the person looking.
 */
const OVERDUE_TASKS_OF_AGENCY = `
       FROM tasks t
       JOIN clients c ON c.id = t.client_id
      WHERE t.agency_id = $1
        AND c.agency_id = $1
        AND c.archived_at IS NULL
        AND t.status <> 'done'
        AND t.due_date < $2::date`;

export type OverdueTotals = { clients: number; tasks: number };

export function buildCountOverdueQuery(agencyId: number, today: string) {
  return {
    text: `SELECT count(DISTINCT t.client_id)::int AS clients, count(*)::int AS tasks
             ${OVERDUE_TASKS_OF_AGENCY}`,
    values: [agencyId, today],
  };
}

export async function countOverdue(db: Db, agencyId: number, today: string): Promise<OverdueTotals> {
  const { rows } = await db.query<OverdueTotals>(buildCountOverdueQuery(agencyId, today));
  return rows[0]!;
}

/** A client with overdue tasks, plus its sort key, which the next page's cursor is built from. */
export type OverdueClientRow = {
  id: number;
  name: string;
  status: ClientStatus;
  overdueCount: number;
  /** The due date of its most overdue task. */
  oldestDueDate: string;
  sortKey: string;
};

export type OverdueClientOptions = {
  today: string;
  /** Start after this position (from the previous page's last row). */
  after?: OverdueCursor;
  limit: number;
};

/**
 * The clients with overdue tasks, worst first: the oldest overdue due date first, then the
 * most overdue tasks, then A to Z (lower-cased by Postgres, as in the client list), then id,
 * so the order is total and a page boundary can never skip or repeat a client.
 *
 * The query builders are exported so the benchmark script measures exactly this SQL.
 */
export function buildOverdueClientsQuery(agencyId: number, options: OverdueClientOptions) {
  const values: unknown[] = [agencyId, options.today];
  let afterPosition = '';
  if (options.after) {
    const { oldestDueDate, overdueCount, sortKey, id } = options.after;
    values.push(oldestDueDate, -overdueCount, sortKey, id);
    // Row comparison, in the same order as ORDER BY. The count is sorted most first, so it is
    // compared negated: -5 < -3 puts a client with 5 overdue tasks before one with 3.
    afterPosition = `WHERE ("oldestDueDate", -"overdueCount", "sortKey", id) > ($3::date, $4::int, $5::text, $6::int)`;
  }
  values.push(options.limit);

  return {
    text: `SELECT id, name, status, "overdueCount", "oldestDueDate", "sortKey"
             FROM (
               SELECT c.id, c.name, c.status, lower(c.name) AS "sortKey",
                      count(*)::int AS "overdueCount", min(t.due_date) AS "oldestDueDate"
                 ${OVERDUE_TASKS_OF_AGENCY}
                GROUP BY c.id
             ) per_client
            ${afterPosition}
            ORDER BY "oldestDueDate", "overdueCount" DESC, "sortKey", id
            LIMIT $${values.length}`,
    values,
  };
}

export async function listOverdueClients(
  db: Db,
  agencyId: number,
  options: OverdueClientOptions,
): Promise<OverdueClientRow[]> {
  const { rows } = await db.query<OverdueClientRow>(buildOverdueClientsQuery(agencyId, options));
  return rows;
}

/** A task that an overdue task needs and that is not done yet. */
export type WaitingForTask = { id: number; title: string; dueDate: string; status: TaskStatus };

export type OverdueTaskRow = {
  id: number;
  clientId: number;
  title: string;
  dueDate: string;
  status: TaskStatus;
  /** Whole days between the due date and today: 1 when it was due yesterday. */
  daysOverdue: number;
  /** How many tasks it needs that are not done: what it may be stuck behind. */
  waitingForCount: number;
  /** The first of those, soonest due first; at most the number asked for. */
  waitingFor: WaitingForTask[];
};

/*
 * The tasks that task r needs and that are not done. Both the link and the needed task are
 * filtered by agency: the database already refuses a link between two agencies, and this
 * query would not show the other agency's task even if one got in.
 */
const UNFINISHED_PREREQUISITES = `
                 FROM task_dependencies d
                 JOIN tasks n ON n.id = d.depends_on_task_id
                WHERE d.agency_id = $1 AND n.agency_id = $1
                  AND d.task_id = r.id AND n.status <> 'done'`;

export type OverdueTaskLimits = {
  /** The most overdue tasks to return for each client. */
  perClient: number;
  /** The most unfinished needed tasks to return for each task. */
  waitingForPerTask: number;
};

/**
 * The most overdue tasks of each of these clients, most overdue first (oldest due date,
 * then id), with the unfinished tasks each one needs. Both lists are capped, so one client
 * with hundreds of late tasks, or one task that needs hundreds of others, cannot make the
 * page huge.
 */
export async function listOverdueTasksOfClients(
  db: Db,
  agencyId: number,
  today: string,
  clientIds: number[],
  limits: OverdueTaskLimits,
): Promise<OverdueTaskRow[]> {
  if (clientIds.length === 0) return [];
  const { rows } = await db.query<OverdueTaskRow>(
    buildOverdueTasksQuery(agencyId, today, clientIds, limits),
  );
  return rows;
}

export function buildOverdueTasksQuery(
  agencyId: number,
  today: string,
  clientIds: number[],
  limits: OverdueTaskLimits,
) {
  // The tasks are numbered within each client, and only the first `perClient` are kept.
  // "Waiting for" is looked up only for the tasks kept, not for every overdue task.
  return {
    text: `SELECT r.id, r."clientId", r.title, r."dueDate", r.status, r."daysOverdue",
            (SELECT count(*)::int ${UNFINISHED_PREREQUISITES}) AS "waitingForCount",
            COALESCE(
              (SELECT json_agg(w ORDER BY w."dueDate", w.id)
                 FROM (SELECT n.id, n.title, n.due_date AS "dueDate", n.status
                         ${UNFINISHED_PREREQUISITES}
                        ORDER BY n.due_date, n.id
                        LIMIT $5) w),
              '[]'::json) AS "waitingFor"
       FROM (
         SELECT t.id, t.client_id AS "clientId", t.title, t.due_date AS "dueDate", t.status,
                $2::date - t.due_date AS "daysOverdue",
                row_number() OVER (PARTITION BY t.client_id ORDER BY t.due_date, t.id) AS position
           ${OVERDUE_TASKS_OF_AGENCY}
            AND t.client_id = ANY($3::int[])
       ) r
      WHERE r.position <= $4
      ORDER BY r."clientId", r."dueDate", r.id`,
    values: [agencyId, today, clientIds, limits.perClient, limits.waitingForPerTask],
  };
}
