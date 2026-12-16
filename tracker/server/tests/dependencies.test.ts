import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { signUp, type Browser } from './helpers.js';

const app = createApp();

let browser: Browser;
let clientId: number;

type Task = { id: number; title: string; status: string; dependsOn: number[] };

beforeEach(async () => {
  browser = await signUp(app);
  clientId = (await browser.post('/api/clients').send({ name: 'Acme' })).body.id;
});

async function createTask(title: string, status = 'todo', forClient = clientId): Promise<Task> {
  const res = await browser
    .post(`/api/clients/${forClient}/tasks`)
    .send({ title, dueDate: '2026-12-31', status });
  expect(res.status).toBe(201);
  return res.body;
}

/** `task` needs `needed`. */
const addLink = (task: Task | number, needed: Task | number) =>
  browser.put(`/api/tasks/${idOf(task)}/dependencies/${idOf(needed)}`);
const removeLink = (task: Task | number, needed: Task | number) =>
  browser.delete(`/api/tasks/${idOf(task)}/dependencies/${idOf(needed)}`);
const setStatus = (task: Task, status: string) =>
  browser.patch(`/api/tasks/${task.id}`).send({ status });
const idOf = (task: Task | number) => (typeof task === 'number' ? task : task.id);

async function linkCount(): Promise<number> {
  const { rows } = await pool.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM task_dependencies',
  );
  return rows[0]!.count;
}

/** Opens database connections first, so requests sent together really run together. */
async function warmUpConnections() {
  await Promise.all(Array.from({ length: 4 }, () => pool.query('SELECT pg_sleep(0.05)')));
}

describe('adding and removing dependencies', () => {
  it('adds a link and shows it on the task and in the list', async () => {
    const brief = await createTask('Write brief');
    const design = await createTask('Design');

    const res = await addLink(design, brief);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: design.id, dependsOn: [brief.id] });
    const list = await browser.get(`/api/clients/${clientId}/tasks`);
    expect(list.body.items.map((task: Task) => task.dependsOn)).toEqual([[], [brief.id]]);
  });

  it('adds the same link only once', async () => {
    const brief = await createTask('Write brief');
    const design = await createTask('Design');

    await addLink(design, brief);
    const again = await addLink(design, brief);

    expect(again.status).toBe(200);
    expect(again.body.dependsOn).toEqual([brief.id]);
    expect(await linkCount()).toBe(1);
  });

  it('removes a link, and removing it again changes nothing', async () => {
    const brief = await createTask('Write brief');
    const design = await createTask('Design');
    await addLink(design, brief);

    const removed = await removeLink(design, brief);
    const again = await removeLink(design, brief);

    expect(removed.status).toBe(200);
    expect(removed.body.dependsOn).toEqual([]);
    expect(again.status).toBe(200);
  });

  it('refuses a task depending on itself', async () => {
    const task = await createTask('Write brief');

    const res = await addLink(task, task);

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('A task cannot depend on itself');
  });

  it.each([['2000000000'], ['abc'], ['-1']])('answers 404 for a needed task with the id %s', async (id) => {
    const task = await createTask('Write brief');

    const res = await browser.put(`/api/tasks/${task.id}/dependencies/${id}`);

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Task not found');
  });

  it("refuses a link to another client's task", async () => {
    const otherClientId = (await browser.post('/api/clients').send({ name: 'Other' })).body.id;
    const task = await createTask('Design');
    const otherClientsTask = await createTask('Their brief', 'todo', otherClientId);

    const res = await addLink(task, otherClientsTask);

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('A task can only depend on tasks of the same client');
  });

  it("is refused by the database too, for another client's task, whatever the code does", async () => {
    const otherClientId = (await browser.post('/api/clients').send({ name: 'Other' })).body.id;
    const task = await createTask('Design');
    const otherClientsTask = await createTask('Their brief', 'todo', otherClientId);
    const { rows } = await pool.query<{ agency_id: number }>('SELECT agency_id FROM clients LIMIT 1');

    for (const claimedClientId of [clientId, otherClientId]) {
      await expect(
        pool.query(
          `INSERT INTO task_dependencies (agency_id, client_id, task_id, depends_on_task_id)
           VALUES ($1, $2, $3, $4)`,
          [rows[0]!.agency_id, claimedClientId, task.id, otherClientsTask.id],
        ),
      ).rejects.toThrow(/violates foreign key constraint/);
    }
  });

  it('answers 404 once the client is archived', async () => {
    const brief = await createTask('Write brief');
    const design = await createTask('Design');
    await browser.post(`/api/clients/${clientId}/archive`);

    expect((await addLink(design, brief)).status).toBe(404);
    expect((await removeLink(design, brief)).status).toBe(404);
  });
});

describe('loops', () => {
  it('refuses A needs B when B already needs A, and says why', async () => {
    const a = await createTask('A');
    const b = await createTask('B');
    await addLink(b, a);

    const res = await addLink(a, b);

    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: 'DEPENDENCY_LOOP',
      message: 'That would make a loop: "A" needs "B", and "B" needs "A"',
    });
    expect(await linkCount()).toBe(1);
  });

  it('refuses a longer loop, and names every task in it', async () => {
    const [a, b, c] = [await createTask('A'), await createTask('B'), await createTask('C')];
    await addLink(a, b);
    await addLink(b, c);

    const res = await addLink(c, a);

    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe(
      'That would make a loop: "C" needs "A", "A" needs "B", and "B" needs "C"',
    );
  });

  it('allows two tasks to need the same task (a diamond is not a loop)', async () => {
    const [top, left, right, bottom] = [
      await createTask('Launch'),
      await createTask('Copy'),
      await createTask('Design'),
      await createTask('Brief'),
    ];

    for (const [task, needed] of [[top, left], [top, right], [left, bottom], [right, bottom]] as const) {
      expect((await addLink(task, needed)).status).toBe(200);
    }
  });

  it('saves only one of "A needs B" and "B needs A" sent at the same moment', async () => {
    const a = await createTask('A');
    const b = await createTask('B');
    await warmUpConnections();

    const responses = await Promise.all([addLink(a, b), addLink(b, a)]);

    expect(responses.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(await linkCount()).toBe(1);
  });
});

describe('starting a task that needs other tasks', () => {
  it('refuses in progress until every needed task is done, and names them', async () => {
    const brief = await createTask('Write brief');
    const call = await createTask('Kickoff call');
    const design = await createTask('Design');
    await addLink(design, brief);
    await addLink(design, call);

    const res = await setStatus(design, 'in_progress');

    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: 'WAITING_FOR_TASKS',
      message: '"Design" cannot start until "Write brief" and "Kickoff call" are done',
    });
  });

  it('refuses done too, so the rule cannot be skipped by going straight to done', async () => {
    const brief = await createTask('Write brief', 'in_progress');
    const design = await createTask('Design');
    await addLink(design, brief);

    const res = await setStatus(design, 'done');

    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('"Design" cannot be marked done until "Write brief" is done');
  });

  it('allows it once every needed task is done', async () => {
    const brief = await createTask('Write brief');
    const design = await createTask('Design');
    await addLink(design, brief);

    await setStatus(brief, 'done');
    const res = await setStatus(design, 'in_progress');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('in_progress');
  });

  it('allows it once the link is removed', async () => {
    const brief = await createTask('Write brief');
    const design = await createTask('Design');
    await addLink(design, brief);

    await removeLink(design, brief);

    expect((await setStatus(design, 'in_progress')).status).toBe(200);
  });

  it('still allows renaming and moving the due date of a task that is waiting', async () => {
    const brief = await createTask('Write brief');
    const design = await createTask('Design');
    await addLink(design, brief);

    const res = await browser
      .patch(`/api/tasks/${design.id}`)
      .send({ title: 'Design v2', dueDate: '2027-01-15' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: 'Design v2', status: 'todo' });
  });

  it('lists at most 3 names in the message', async () => {
    const design = await createTask('Design');
    for (const title of ['A', 'B', 'C', 'D', 'E']) await addLink(design, await createTask(title));

    const res = await setStatus(design, 'in_progress');

    expect(res.body.error.message).toBe('"Design" cannot start until "A", "B", "C" and 2 more are done');
  });
});

describe('keeping the rule true after a task has started', () => {
  it('refuses making a started task need a task that is not done', async () => {
    const design = await createTask('Design', 'in_progress');
    const brief = await createTask('Write brief');

    const res = await addLink(design, brief);

    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: 'TASK_ALREADY_STARTED',
      message: '"Design" has already started, so it cannot wait for "Write brief", which is not done',
    });
  });

  it('allows a started task to need a task that is already done', async () => {
    const design = await createTask('Design', 'in_progress');
    const brief = await createTask('Write brief', 'done');

    const res = await addLink(design, brief);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'in_progress', dependsOn: [brief.id] });
    expect(await linkCount()).toBe(1);
  });

  it('refuses reopening a done task while a task that needs it has started', async () => {
    const brief = await createTask('Write brief', 'done');
    const design = await createTask('Design');
    await addLink(design, brief);
    await setStatus(design, 'in_progress');

    for (const status of ['todo', 'in_progress']) {
      const res = await setStatus(brief, status);
      expect(res.status).toBe(409);
      expect(res.body.error).toEqual({
        code: 'NEEDED_BY_STARTED_TASKS',
        message:
          '"Write brief" cannot be reopened: "Design" needs it and has already started. ' +
          'Move that task back to To do first',
      });
    }
  });

  it('allows reopening once the tasks that need it are back to To do', async () => {
    const brief = await createTask('Write brief', 'done');
    const design = await createTask('Design');
    await addLink(design, brief);
    await setStatus(design, 'in_progress');

    await setStatus(design, 'todo');
    const res = await setStatus(brief, 'todo');

    expect(res.status).toBe(200);
    const list = await browser.get(`/api/clients/${clientId}/tasks`);
    expect(list.body.items).toEqual([
      expect.objectContaining({ title: 'Write brief', status: 'todo' }),
      expect.objectContaining({ title: 'Design', status: 'todo', dependsOn: [brief.id] }),
    ]);
  });

  it('lets only one of "start Design" and "reopen its needed task" through at the same moment', async () => {
    const brief = await createTask('Write brief', 'done');
    const design = await createTask('Design');
    await addLink(design, brief);
    await warmUpConnections();

    const [start, reopen] = await Promise.all([
      setStatus(design, 'in_progress'),
      setStatus(brief, 'todo'),
    ]);

    expect([start.status, reopen.status].sort()).toEqual([200, 409]);
    const list = await browser.get(`/api/clients/${clientId}/tasks`);
    const statuses = Object.fromEntries(list.body.items.map((task: Task) => [task.title, task.status]));
    // Either Design started and Write brief stayed done, or neither: never both changed.
    expect(statuses).not.toEqual({ 'Write brief': 'todo', Design: 'in_progress' });
  });
});
