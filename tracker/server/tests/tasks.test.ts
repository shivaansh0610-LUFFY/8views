import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

const app = createApp();

let clientId: number;

beforeEach(async () => {
  const res = await request(app).post('/api/clients').send({ name: 'Acme' });
  clientId = res.body.id;
});

async function createTask(body: object) {
  const res = await request(app).post(`/api/clients/${clientId}/tasks`).send(body);
  expect(res.status).toBe(201);
  return res.body as { id: number; title: string; dueDate: string; status: string };
}

describe('POST /api/clients/:id/tasks', () => {
  it('creates a task with status todo by default', async () => {
    const res = await request(app)
      .post(`/api/clients/${clientId}/tasks`)
      .send({ title: ' Write brief ', dueDate: '2026-12-31' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      clientId,
      title: 'Write brief',
      dueDate: '2026-12-31',
      status: 'todo',
    });
  });

  it('returns the due date exactly as sent, with no time-zone shift', async () => {
    const task = await createTask({ title: 'New year', dueDate: '2027-01-01' });

    expect(task.dueDate).toBe('2027-01-01');
  });

  it('accepts 29 February in a leap year', async () => {
    const task = await createTask({ title: 'Leap', dueDate: '2028-02-29' });

    expect(task.dueDate).toBe('2028-02-29');
  });

  // JavaScript's Date.UTC reads the years 0-99 as 1900-1999, which once rejected these.
  it.each([['0001-01-01'], ['0099-12-31']])('accepts %s, a real date in the years 1 to 99', async (dueDate) => {
    const task = await createTask({ title: 'Ancient', dueDate });

    expect(task.dueDate).toBe(dueDate);
  });

  it.each([
    ['30 February', '2026-02-30'],
    ['29 February outside a leap year', '2027-02-29'],
    ['31 April', '2026-04-31'],
    ['month 13', '2026-13-01'],
    ['day-month-year order', '31-12-2026'],
    ['a date with a time', '2026-12-31T10:00:00Z'],
    ['words', 'tomorrow'],
    ['year 0, which the calendar does not have', '0000-01-01'],
  ])('rejects %s as a due date', async (_case, dueDate) => {
    const res = await request(app)
      .post(`/api/clients/${clientId}/tasks`)
      .send({ title: 'Task', dueDate });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe(
      'Due date must be a real date in YYYY-MM-DD format, for example 2026-12-31',
    );
  });

  it('rejects a title with a control character such as a line break inside it', async () => {
    const res = await request(app)
      .post(`/api/clients/${clientId}/tasks`)
      .send({ title: 'Write\nbrief', dueDate: '2026-12-31' });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Title contains a character that is not allowed');
  });

  it('treats an empty due date (a blank date field) as missing', async () => {
    const res = await request(app)
      .post(`/api/clients/${clientId}/tasks`)
      .send({ title: 'Task', dueDate: '' });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Due date is required');
  });

  it('lists every missing field at once', async () => {
    const res = await request(app).post(`/api/clients/${clientId}/tasks`).send({});

    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { field: 'title', message: 'Title is required' },
      { field: 'dueDate', message: 'Due date is required' },
    ]);
  });

  it('answers 404 for a client that does not exist', async () => {
    const res = await request(app)
      .post('/api/clients/999/tasks')
      .send({ title: 'Task', dueDate: '2026-12-31' });

    expect(res.status).toBe(404);
  });

  it('answers 404 for an archived client', async () => {
    await request(app).post(`/api/clients/${clientId}/archive`);

    const res = await request(app)
      .post(`/api/clients/${clientId}/tasks`)
      .send({ title: 'Task', dueDate: '2026-12-31' });

    expect(res.status).toBe(404);
  });
});

describe('GET /api/clients/:id/tasks', () => {
  it('returns an empty list for a client with no tasks', async () => {
    const res = await request(app).get(`/api/clients/${clientId}/tasks`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [] });
  });

  it('lists the soonest due first, and keeps creation order for the same day', async () => {
    await createTask({ title: 'Later', dueDate: '2027-03-01' });
    await createTask({ title: 'Same day A', dueDate: '2027-01-15' });
    await createTask({ title: 'Same day B', dueDate: '2027-01-15' });
    await createTask({ title: 'Soonest', dueDate: '2026-12-20' });

    const res = await request(app).get(`/api/clients/${clientId}/tasks`);

    expect(res.body.items.map((task: { title: string }) => task.title)).toEqual([
      'Soonest',
      'Same day A',
      'Same day B',
      'Later',
    ]);
  });

  it("does not show another client's tasks", async () => {
    const other = await request(app).post('/api/clients').send({ name: 'Other' });
    await request(app)
      .post(`/api/clients/${other.body.id}/tasks`)
      .send({ title: 'Not yours', dueDate: '2026-12-31' });

    const res = await request(app).get(`/api/clients/${clientId}/tasks`);

    expect(res.body.items).toEqual([]);
  });
});

describe('PATCH /api/tasks/:id', () => {
  it('changes the status', async () => {
    const task = await createTask({ title: 'Task', dueDate: '2026-12-31' });

    const res = await request(app).patch(`/api/tasks/${task.id}`).send({ status: 'in_progress' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: task.id, title: 'Task', status: 'in_progress' });
  });

  it('rejects an unknown status', async () => {
    const task = await createTask({ title: 'Task', dueDate: '2026-12-31' });

    const res = await request(app).patch(`/api/tasks/${task.id}`).send({ status: 'finished' });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Status must be "todo", "in_progress" or "done"');
  });

  it('answers 404 for a task that does not exist', async () => {
    const res = await request(app).patch('/api/tasks/999').send({ status: 'done' });

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Task not found');
  });

  it('answers 404 once the task’s client is archived', async () => {
    const task = await createTask({ title: 'Task', dueDate: '2026-12-31' });
    await request(app).post(`/api/clients/${clientId}/archive`);

    const res = await request(app).patch(`/api/tasks/${task.id}`).send({ status: 'done' });

    expect(res.status).toBe(404);
  });
});
