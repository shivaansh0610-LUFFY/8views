import { pool } from '../db/pool.js';
import type { Db } from '../db/transaction.js';
import type { CreateTaskInput, TaskStatus, UpdateTaskInput } from '../schemas/tasks.js';

export type Task = {
  id: number;
  clientId: number;
  title: string;
  /** A calendar day as 'YYYY-MM-DD' (see the DATE parser in db/pool.ts). */
  dueDate: string;
  status: TaskStatus;
  /** Ids of the tasks this one needs: it cannot start until they are done. */
  dependsOn: number[];
  createdAt: Date;
  updatedAt: Date;
};

const TASK_COLUMNS = `t.id, t.client_id AS "clientId", t.title, t.due_date AS "dueDate", t.status,
  ARRAY(SELECT d.depends_on_task_id FROM task_dependencies d WHERE d.task_id = t.id ORDER BY 1)
    AS "dependsOn",
  t.created_at AS "createdAt", t.updated_at AS "updatedAt"`;

/** A client's tasks, soonest due first; id breaks ties so the order never changes between loads. */
export async function listTasksForClient(agencyId: number, clientId: number): Promise<Task[]> {
  const { rows } = await pool.query<Task>(
    `SELECT ${TASK_COLUMNS}
       FROM tasks t
      WHERE t.client_id = $1 AND t.agency_id = $2
      ORDER BY t.due_date, t.id`,
    [clientId, agencyId],
  );
  return rows;
}

/**
 * The task, if it belongs to this agency and its client is not archived. Tasks of an
 * archived client are hidden like the client itself.
 */
export async function findTask(db: Db, agencyId: number, taskId: number): Promise<Task | null> {
  const { rows } = await db.query<Task>(
    `SELECT ${TASK_COLUMNS}
       FROM tasks t
       JOIN clients c ON c.id = t.client_id
      WHERE t.id = $1 AND t.agency_id = $2 AND c.archived_at IS NULL`,
    [taskId, agencyId],
  );
  return rows[0] ?? null;
}

/** Titles by id, for error messages. */
export async function findTaskTitles(
  db: Db,
  agencyId: number,
  taskIds: number[],
): Promise<Map<number, string>> {
  const { rows } = await db.query<{ id: number; title: string }>(
    'SELECT id, title FROM tasks WHERE agency_id = $1 AND id = ANY($2::int[])',
    [agencyId, taskIds],
  );
  return new Map(rows.map((row) => [row.id, row.title]));
}

/**
 * Locks the row of the task's client until the transaction ends (FOR UPDATE): another
 * transaction asking for the same lock waits until this one commits or rolls back.
 * Returns false if the task is not found (other agency, archived client, no such id).
 */
export async function lockClientOfTask(db: Db, agencyId: number, taskId: number): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT c.id
       FROM tasks t
       JOIN clients c ON c.id = t.client_id
      WHERE t.id = $1 AND t.agency_id = $2 AND c.archived_at IS NULL
        FOR UPDATE OF c`,
    [taskId, agencyId],
  );
  return rows.length === 1;
}

export async function insertTask(
  agencyId: number,
  clientId: number,
  input: CreateTaskInput,
): Promise<Task> {
  const { rows } = await pool.query<Task>(
    `INSERT INTO tasks AS t (agency_id, client_id, title, due_date, status)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${TASK_COLUMNS}`,
    [agencyId, clientId, input.title, input.dueDate, input.status],
  );
  return rows[0]!;
}

/**
 * Changes only the fields that were sent. Tasks of an archived client are hidden like the
 * client itself, so the join to clients makes them "not found" here too.
 */
export async function updateTask(
  db: Db,
  agencyId: number,
  taskId: number,
  changes: UpdateTaskInput,
): Promise<Task | null> {
  const { rows } = await db.query<Task>(
    `UPDATE tasks t
        SET title      = COALESCE($3, t.title),
            due_date   = COALESCE($4::date, t.due_date),
            status     = COALESCE($5, t.status),
            updated_at = now()
       FROM clients c
      WHERE t.id = $1 AND t.agency_id = $2
        AND c.id = t.client_id AND c.archived_at IS NULL
      RETURNING ${TASK_COLUMNS}`,
    [taskId, agencyId, changes.title ?? null, changes.dueDate ?? null, changes.status ?? null],
  );
  return rows[0] ?? null;
}
