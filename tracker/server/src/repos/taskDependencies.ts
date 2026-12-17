import type { Db } from '../db/transaction.js';
import type { DependencyLink } from '../lib/dependencyGraph.js';

/** Every "needs" link between the tasks of one client. */
export async function listLinksForClient(
  db: Db,
  agencyId: number,
  clientId: number,
): Promise<DependencyLink[]> {
  // Through tasks, whose index on client_id finds the client's tasks; then the primary key
  // finds each task's links.
  const { rows } = await db.query<DependencyLink>(
    `SELECT d.task_id AS "taskId", d.depends_on_task_id AS "dependsOnTaskId"
       FROM task_dependencies d
       JOIN tasks t ON t.id = d.task_id
      WHERE d.agency_id = $1 AND t.client_id = $2`,
    [agencyId, clientId],
  );
  return rows;
}

/** Adding a link that already exists changes nothing. Both tasks belong to `clientId`. */
export async function insertLink(
  db: Db,
  agencyId: number,
  clientId: number,
  link: DependencyLink,
): Promise<void> {
  await db.query(
    `INSERT INTO task_dependencies (agency_id, client_id, task_id, depends_on_task_id)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING`,
    [agencyId, clientId, link.taskId, link.dependsOnTaskId],
  );
}

export async function deleteLink(db: Db, agencyId: number, link: DependencyLink): Promise<void> {
  await db.query(
    `DELETE FROM task_dependencies
      WHERE agency_id = $1 AND task_id = $2 AND depends_on_task_id = $3`,
    [agencyId, link.taskId, link.dependsOnTaskId],
  );
}

// The two queries below filter both the link and the task it leads to by agency. The database
// already refuses a link between two agencies; these would not show the other agency's task
// title even if one got in.

/** Titles of the tasks this task needs that are not done yet. */
export async function listUnfinishedPrerequisites(
  db: Db,
  agencyId: number,
  taskId: number,
): Promise<string[]> {
  const { rows } = await db.query<{ title: string }>(
    `SELECT t.title
       FROM task_dependencies d
       JOIN tasks t ON t.id = d.depends_on_task_id
      WHERE d.agency_id = $1 AND t.agency_id = $1 AND d.task_id = $2 AND t.status <> 'done'
      ORDER BY t.due_date, t.id`,
    [agencyId, taskId],
  );
  return rows.map((row) => row.title);
}

/** Titles of the tasks that need this task and have already started (in progress or done). */
export async function listStartedDependents(
  db: Db,
  agencyId: number,
  taskId: number,
): Promise<string[]> {
  const { rows } = await db.query<{ title: string }>(
    `SELECT t.title
       FROM task_dependencies d
       JOIN tasks t ON t.id = d.task_id
      WHERE d.agency_id = $1 AND t.agency_id = $1 AND d.depends_on_task_id = $2 AND t.status <> 'todo'
      ORDER BY t.due_date, t.id`,
    [agencyId, taskId],
  );
  return rows.map((row) => row.title);
}
