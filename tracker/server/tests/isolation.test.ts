import type pg from 'pg';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { listOverdueTasksOfClients } from '../src/repos/overdue.js';
import { listStartedDependents, listUnfinishedPrerequisites } from '../src/repos/taskDependencies.js';
import { signUp, type Browser } from './helpers.js';

// Agency A must never see or change agency B's clients or tasks, even by guessing ids.
const app = createApp();

let agencyA: Browser;
let agencyB: Browser;
let clientOfA: { id: number; name: string };
let taskOfA: { id: number; title: string };
let taskOfB: { id: number; clientId: number };

const NO_SUCH_ID = 2_000_000_000;

beforeEach(async () => {
  agencyA = await signUp(app, 'Agency A');
  agencyB = await signUp(app, 'Agency B');

  clientOfA = (await agencyA.post('/api/clients').send({ name: 'Secret Client of A' })).body;
  taskOfA = (
    await agencyA
      .post(`/api/clients/${clientOfA.id}/tasks`)
      .send({ title: 'Secret task of A', dueDate: '2026-12-31' })
  ).body;

  const clientOfB = (await agencyB.post('/api/clients').send({ name: 'Client of B' })).body;
  taskOfB = (
    await agencyB
      .post(`/api/clients/${clientOfB.id}/tasks`)
      .send({ title: 'Task of B', dueDate: '2026-12-31' })
  ).body;
});

/** Every request that names a client or task id, as agency B would send it with id `id`. */
const requestsNamingAClient: [string, (id: number) => ReturnType<Browser['get']>][] = [
  ['GET /api/clients/:id', (id) => agencyB.get(`/api/clients/${id}`)],
  ['PATCH /api/clients/:id', (id) => agencyB.patch(`/api/clients/${id}`).send({ name: 'Hacked' })],
  ['POST /api/clients/:id/archive', (id) => agencyB.post(`/api/clients/${id}/archive`)],
  ['GET /api/clients/:id/tasks', (id) => agencyB.get(`/api/clients/${id}/tasks`)],
  [
    'POST /api/clients/:id/tasks',
    (id) => agencyB.post(`/api/clients/${id}/tasks`).send({ title: 'Planted', dueDate: '2026-12-31' }),
  ],
];

const requestsNamingATask: typeof requestsNamingAClient = [
  ['PATCH /api/tasks/:id', (id) => agencyB.patch(`/api/tasks/${id}`).send({ status: 'done', title: 'Hacked' })],
  // The other agency's task as the one that would wait...
  ['PUT /api/tasks/:id/dependencies/:own', (id) => agencyB.put(`/api/tasks/${id}/dependencies/${taskOfB.id}`)],
  ['DELETE /api/tasks/:id/dependencies/:own', (id) => agencyB.delete(`/api/tasks/${id}/dependencies/${taskOfB.id}`)],
  // ...and as the one it would wait for.
  ['PUT /api/tasks/:own/dependencies/:id', (id) => agencyB.put(`/api/tasks/${taskOfB.id}/dependencies/${id}`)],
];

describe('one agency guessing the ids of another', () => {
  it.each(requestsNamingAClient)(
    '%s with the other agency’s client id gets the same 404 as an id that does not exist',
    async (_route, send) => {
      const guessed = await send(clientOfA.id);
      const missing = await send(NO_SUCH_ID);

      expect(guessed.status).toBe(404);
      // Identical answers: B cannot even tell that the client exists.
      expect(guessed.body).toEqual(missing.body);
    },
  );

  it.each(requestsNamingATask)(
    '%s with the other agency’s task id gets the same 404 as an id that does not exist',
    async (_route, send) => {
      const guessed = await send(taskOfA.id);
      const missing = await send(NO_SUCH_ID);

      expect(guessed.status).toBe(404);
      expect(guessed.body).toEqual(missing.body);
    },
  );

  it('leaves the other agency’s data exactly as it was', async () => {
    for (const [, send] of requestsNamingAClient) await send(clientOfA.id);
    for (const [, send] of requestsNamingATask) await send(taskOfA.id);

    const client = await agencyA.get(`/api/clients/${clientOfA.id}`);
    expect(client.status).toBe(200);
    expect(client.body.name).toBe('Secret Client of A');
    const tasks = await agencyA.get(`/api/clients/${clientOfA.id}/tasks`);
    expect(tasks.body.items).toEqual([
      expect.objectContaining({ id: taskOfA.id, title: 'Secret task of A', status: 'todo', dependsOn: [] }),
    ]);
    const { rows } = await pool.query('SELECT 1 FROM task_dependencies');
    expect(rows).toEqual([]);
  });
});

describe('lists', () => {
  it('show each agency only its own clients', async () => {
    const listOfA = await agencyA.get('/api/clients');
    const listOfB = await agencyB.get('/api/clients');

    expect(listOfA.body.items.map((client: { name: string }) => client.name)).toEqual(['Secret Client of A']);
    expect(listOfB.body.items.map((client: { name: string }) => client.name)).toEqual(['Client of B']);
  });

  it('do not find the other agency’s clients by searching for their name', async () => {
    const res = await agencyB.get('/api/clients').query({ search: 'Secret' });

    expect(res.body.items).toEqual([]);
  });

  it('stay separate when one agency sends a cursor taken from the other agency’s list', async () => {
    // A cursor is only a position in A-to-Z order. It filters nothing by itself; the query
    // still filters by the agency of the session.
    for (const name of ['Alpha of A', 'Beta of A']) await agencyA.post('/api/clients').send({ name });
    await agencyB.post('/api/clients').send({ name: 'Zulu of B' });
    const pageOfA = await agencyA.get('/api/clients').query({ limit: 1 });

    const res = await agencyB.get('/api/clients').query({ cursor: pageOfA.body.nextCursor });

    expect(res.status).toBe(200);
    expect(res.body.items.map((client: { name: string }) => client.name)).toEqual([
      'Client of B',
      'Zulu of B',
    ]);
  });
});

describe('the overdue list', () => {
  it('shows each agency only its own late tasks, and counts only those', async () => {
    // Both agencies have one task due 2026-12-31 (see beforeEach).
    const res = await agencyB.get('/api/overdue').query({ today: '2027-01-01' });

    expect(res.status).toBe(200);
    expect(res.body.totals).toEqual({ clients: 1, tasks: 1 });
    expect(res.body.items).toEqual([
      expect.objectContaining({ name: 'Client of B', tasks: [expect.objectContaining({ title: 'Task of B' })] }),
    ]);
  });

  it('shows what a late task is waiting for to its own agency only', async () => {
    const prerequisite = await agencyA
      .post(`/api/clients/${clientOfA.id}/tasks`)
      .send({ title: 'Secret prerequisite of A', dueDate: '2026-12-01' });
    await agencyA.put(`/api/tasks/${taskOfA.id}/dependencies/${prerequisite.body.id}`).expect(200);

    const listOfA = await agencyA.get('/api/overdue').query({ today: '2027-01-01' });
    const listOfB = await agencyB.get('/api/overdue').query({ today: '2027-01-01' });

    // A sees the link, so the checks on B below would catch it leaking.
    const lateTasksOfA = listOfA.body.items[0].tasks as { title: string; waitingFor: { title: string }[] }[];
    expect(lateTasksOfA.find((task) => task.title === 'Secret task of A')!.waitingFor).toEqual([
      expect.objectContaining({ title: 'Secret prerequisite of A' }),
    ]);
    // B sees its own task, waiting for nothing, and no text of A's anywhere.
    expect(listOfB.body.items).toEqual([
      expect.objectContaining({
        name: 'Client of B',
        tasks: [expect.objectContaining({ title: 'Task of B', waitingForCount: 0, waitingFor: [] })],
      }),
    ]);
    expect(JSON.stringify(listOfB.body)).not.toContain('Secret');
  });
});

describe('the database itself', () => {
  it('refuses a task whose agency differs from its client’s agency, whatever the code does', async () => {
    const { rows } = await pool.query<{ id: number }>('SELECT id FROM agencies ORDER BY id');
    const agencyIdOfB = rows[1]!.id;

    await expect(
      pool.query(
        `INSERT INTO tasks (agency_id, client_id, title, due_date) VALUES ($1, $2, 'Planted', '2026-12-31')`,
        [agencyIdOfB, clientOfA.id],
      ),
    ).rejects.toThrow(/violates foreign key constraint/);
  });

  it('refuses a dependency between two agencies’ tasks, whatever the code does', async () => {
    const { rows: owners } = await pool.query<{ client_id: number; agency_id: number }>(
      'SELECT client_id, agency_id FROM tasks WHERE id = ANY($1::int[])',
      [[taskOfA.id, taskOfB.id]],
    );

    // Whichever task's client and agency the row claims, the other task does not match it.
    for (const owner of owners) {
      await expect(
        pool.query(
          `INSERT INTO task_dependencies (agency_id, client_id, task_id, depends_on_task_id)
           VALUES ($1, $2, $3, $4)`,
          [owner.agency_id, owner.client_id, taskOfB.id, taskOfA.id],
        ),
      ).rejects.toThrow(/violates foreign key constraint/);
    }
  });
});

describe('the queries themselves, if a link between two agencies ever got into the database', () => {
  // The database refuses such a link (see above), so the queries cannot be tested against
  // one through the API. Here the foreign keys are dropped inside a transaction, the links
  // are planted, the queries run on the same connection, and everything is rolled back.
  it('show neither agency the other’s task through it', async () => {
    const { rows: agencies } = await pool.query<{ id: number }>('SELECT id FROM agencies ORDER BY id');
    const agencyIdOfB = agencies[1]!.id;
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await dropForeignKeys(db, 'task_dependencies');
      // B's task needs A's task, and A's task, already started, needs B's task.
      await db.query(`UPDATE tasks SET status = 'in_progress' WHERE id = $1`, [taskOfA.id]);
      const planted = await db.query(
        `INSERT INTO task_dependencies (agency_id, client_id, task_id, depends_on_task_id)
         VALUES ($1, $2, $3, $4), ($1, $2, $4, $3)`,
        [agencyIdOfB, taskOfB.clientId, taskOfB.id, taskOfA.id],
      );
      expect(planted.rowCount).toBe(2);

      const lateTasksOfB = await listOverdueTasksOfClients(db, agencyIdOfB, '2027-01-01', [taskOfB.clientId], {
        perClient: 5,
        waitingForPerTask: 3,
      });

      expect(lateTasksOfB).toEqual([
        expect.objectContaining({ title: 'Task of B', waitingForCount: 0, waitingFor: [] }),
      ]);
      expect(await listUnfinishedPrerequisites(db, agencyIdOfB, taskOfB.id)).toEqual([]);
      expect(await listStartedDependents(db, agencyIdOfB, taskOfB.id)).toEqual([]);
    } finally {
      await db.query('ROLLBACK');
      db.release();
    }
  });
});

async function dropForeignKeys(db: pg.PoolClient, table: string): Promise<void> {
  const { rows } = await db.query<{ name: string }>(
    `SELECT conname AS name FROM pg_constraint WHERE conrelid = $1::regclass AND contype = 'f'`,
    [table],
  );
  for (const { name } of rows) await db.query(`ALTER TABLE ${table} DROP CONSTRAINT "${name}"`);
}
