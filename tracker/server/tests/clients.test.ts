import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { signUp, type Browser } from './helpers.js';

const app = createApp();

let browser: Browser;

beforeEach(async () => {
  browser = await signUp(app);
});

async function createClient(body: object) {
  const res = await browser.post('/api/clients').send(body);
  expect(res.status).toBe(201);
  return res.body as { id: number; name: string; status: string };
}

async function listNames(query = '') {
  const res = await browser.get(`/api/clients${query}`);
  expect(res.status).toBe(200);
  return (res.body.items as { name: string }[]).map((client) => client.name);
}

describe('POST /api/clients', () => {
  it('creates a client, trims the name and defaults the status to active', async () => {
    const res = await browser.post('/api/clients').send({ name: '  Acme Pvt Ltd  ' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: 'Acme Pvt Ltd', status: 'active' });
    expect(res.body.id).toEqual(expect.any(Number));
  });

  it.each([
    ['a missing name', {}, 'Name is required'],
    ['a blank name', { name: '   ' }, 'Name cannot be empty'],
    ['a name that is not text', { name: 42 }, 'Name must be text'],
    ['a name over 200 characters', { name: 'x'.repeat(201) }, 'Name must be 200 characters or fewer'],
    ['an unknown status', { name: 'Acme', status: 'deleted' }, 'Status must be "active" or "paused"'],
    ['an unknown field', { name: 'Acme', stauts: 'paused' }, 'Unrecognized key: "stauts"'],
    ['a NUL character, which Postgres cannot store', { name: 'Ac\u0000me' }, 'Name contains a character that is not allowed'],
    ['a control character such as a tab inside it', { name: 'Ac\tme' }, 'Name contains a character that is not allowed'],
  ])('rejects %s with a clear message', async (_case, body, message) => {
    const res = await browser.post('/api/clients').send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toBe(message);
  });

  it('trims tabs and line breaks around the name instead of rejecting them', async () => {
    const res = await browser.post('/api/clients').send({ name: '\tAcme\n' });

    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Acme');
  });

  it('says which field is wrong', async () => {
    const res = await browser.post('/api/clients').send({ name: '' });

    expect(res.body.error.details).toEqual([{ field: 'name', message: 'Name cannot be empty' }]);
  });

  it('treats a request with no body as a missing name', async () => {
    const res = await browser.post('/api/clients');

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Name is required');
  });
});

describe('GET /api/clients', () => {
  it('returns an empty list when there are no clients', async () => {
    const res = await browser.get('/api/clients');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], nextCursor: null });
  });

  it('sorts A to Z ignoring capital letters', async () => {
    await createClient({ name: 'beta' });
    await createClient({ name: 'Alpha' });
    await createClient({ name: 'Charlie' });

    expect(await listNames()).toEqual(['Alpha', 'beta', 'Charlie']);
  });

  it('searches by part of the name, ignoring capital letters', async () => {
    await createClient({ name: 'Blue Ocean Media' });
    await createClient({ name: 'Acme Foods' });

    expect(await listNames('?search=OCEAN')).toEqual(['Blue Ocean Media']);
  });

  it('treats % and _ in a search as plain characters, not wildcards', async () => {
    await createClient({ name: '100% Growth' });
    await createClient({ name: '100 Days' });
    await createClient({ name: 'Snake_Case Ltd' });
    await createClient({ name: 'SnakeXCase Ltd' });

    expect(await listNames('?search=100%25')).toEqual(['100% Growth']);
    expect(await listNames('?search=snake_')).toEqual(['Snake_Case Ltd']);
  });

  it('ignores a search that is only spaces', async () => {
    await createClient({ name: 'Acme' });

    expect(await listNames('?search=%20%20')).toEqual(['Acme']);
  });

  it('rejects a search sent twice', async () => {
    const res = await browser.get('/api/clients?search=a&search=b');

    expect(res.status).toBe(400);
  });
});

describe('GET /api/clients/:id', () => {
  it('returns the client', async () => {
    const client = await createClient({ name: 'Acme', status: 'paused' });

    const res = await browser.get(`/api/clients/${client.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: client.id, name: 'Acme', status: 'paused' });
  });

  it.each(['999', 'abc', '-1', '1.5', '0', '99999999999'])(
    'answers 404, never 500, for the id %s',
    async (id) => {
      const res = await browser.get(`/api/clients/${id}`);

      expect(res.status).toBe(404);
      expect(res.body.error).toEqual({ code: 'NOT_FOUND', message: 'Client not found' });
    },
  );
});

describe('PATCH /api/clients/:id', () => {
  it('changes only the fields sent', async () => {
    const client = await createClient({ name: 'Acme', status: 'active' });

    const res = await browser.patch(`/api/clients/${client.id}`).send({ status: 'paused' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'Acme', status: 'paused' });
  });

  it('rejects a request that changes nothing', async () => {
    const client = await createClient({ name: 'Acme' });

    const res = await browser.patch(`/api/clients/${client.id}`).send({});

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Send at least one field to change: name or status');
  });

  it('rejects renaming to a blank name', async () => {
    const client = await createClient({ name: 'Acme' });

    const res = await browser.patch(`/api/clients/${client.id}`).send({ name: ' ' });

    expect(res.status).toBe(400);
  });

  it('answers 404 for a client that does not exist', async () => {
    const res = await browser.patch('/api/clients/999').send({ name: 'New' });

    expect(res.status).toBe(404);
  });
});

describe('POST /api/clients/:id/archive', () => {
  it('hides the client from the list and from direct access', async () => {
    const client = await createClient({ name: 'Acme' });
    await createClient({ name: 'Blue Ocean' });

    const res = await browser.post(`/api/clients/${client.id}/archive`);

    expect(res.status).toBe(204);
    expect(await listNames()).toEqual(['Blue Ocean']);
    expect((await browser.get(`/api/clients/${client.id}`)).status).toBe(404);
    expect((await browser.patch(`/api/clients/${client.id}`).send({ name: 'X' })).status).toBe(404);
  });

  it('keeps the row in the database (archived, not deleted)', async () => {
    const client = await createClient({ name: 'Acme' });

    await browser.post(`/api/clients/${client.id}/archive`);

    const { rows } = await pool.query('SELECT archived_at FROM clients WHERE id = $1', [client.id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].archived_at).not.toBeNull();
  });

  it('answers 404 when archiving twice', async () => {
    const client = await createClient({ name: 'Acme' });

    await browser.post(`/api/clients/${client.id}/archive`);
    const second = await browser.post(`/api/clients/${client.id}/archive`);

    expect(second.status).toBe(404);
  });
});
