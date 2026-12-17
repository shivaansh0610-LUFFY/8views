import { createHash } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { signUp, TEST_PASSWORD } from './helpers.js';

const app = createApp();

const NEW_ACCOUNT = {
  agencyName: 'Blue Ocean Agency',
  email: 'Owner@BlueOcean.test',
  password: 'a long enough password',
};

/** The session cookie's value from a response's Set-Cookie header. */
function sessionToken(res: request.Response): string {
  const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  const cookie = cookies.find((value) => value.startsWith('tracker_session='));
  if (!cookie) throw new Error('No session cookie was set');
  return cookie.split(';')[0]!.slice('tracker_session='.length);
}

async function count(table: string): Promise<number> {
  const { rows } = await pool.query<{ count: number }>(`SELECT count(*)::int AS count FROM ${table}`);
  return rows[0]!.count;
}

describe('POST /api/auth/register', () => {
  it('creates an agency and its first user, and logs them in', async () => {
    const browser = request.agent(app);

    const res = await browser.post('/api/auth/register').send(NEW_ACCOUNT);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      user: { id: expect.any(Number), email: 'owner@blueocean.test' },
      agency: { id: expect.any(Number), name: 'Blue Ocean Agency' },
    });
    const me = await browser.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body).toEqual(res.body);
  });

  it('puts the session in a cookie that page scripts cannot read and other sites cannot send', async () => {
    const res = await request(app).post('/api/auth/register').send(NEW_ACCOUNT);

    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? [])[0]!;
    expect(cookie).toMatch(/^tracker_session=[\w-]{43};/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/api');
  });

  it('stores a scrypt hash of the password, never the password', async () => {
    await request(app).post('/api/auth/register').send(NEW_ACCOUNT);

    const { rows } = await pool.query<{ password_hash: string }>('SELECT password_hash FROM users');
    expect(rows[0]!.password_hash).toMatch(/^scrypt\$/);
    expect(rows[0]!.password_hash).not.toContain(NEW_ACCOUNT.password);
  });

  it('stores only a hash of the session token', async () => {
    const res = await request(app).post('/api/auth/register').send(NEW_ACCOUNT);
    const token = sessionToken(res);

    const { rows } = await pool.query<{ token_hash: string }>('SELECT token_hash FROM sessions');
    expect(rows).toEqual([{ token_hash: createHash('sha256').update(token).digest('hex') }]);
  });

  it('refuses an email that already has an account, whatever its capital letters', async () => {
    await request(app).post('/api/auth/register').send(NEW_ACCOUNT);

    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...NEW_ACCOUNT, agencyName: 'Copycat', email: ' OWNER@blueocean.TEST ' });

    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: 'EMAIL_TAKEN',
      message: 'An account with this email already exists. Log in instead.',
    });
    // The second agency was rolled back with the user, not left behind empty.
    expect(await count('agencies')).toBe(1);
  });

  it('creates one account when the same email signs up twice at the same moment', async () => {
    const responses = await Promise.all([
      request(app).post('/api/auth/register').send(NEW_ACCOUNT),
      request(app).post('/api/auth/register').send(NEW_ACCOUNT),
    ]);

    expect(responses.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await count('users')).toBe(1);
    expect(await count('agencies')).toBe(1);
  });

  it.each([
    ['nothing at all', {}, 'Agency name is required. Email is required. Password is required'],
    ['a blank agency name', { ...NEW_ACCOUNT, agencyName: '  ' }, 'Agency name cannot be empty'],
    ['an email without a domain', { ...NEW_ACCOUNT, email: 'owner@' }, 'Enter a valid email address, like name@agency.com'],
    ['a short password', { ...NEW_ACCOUNT, password: 'short' }, 'Password must be at least 8 characters'],
    ['a password over 200 characters', { ...NEW_ACCOUNT, password: 'x'.repeat(201) }, 'Password must be 200 characters or fewer'],
    ['an unknown field', { ...NEW_ACCOUNT, agencyId: 1 }, 'Unrecognized key: "agencyId"'],
  ])('rejects %s with a clear message', async (_case, body, message) => {
    const res = await request(app).post('/api/auth/register').send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe(message);
  });
});

describe('POST /api/auth/login', () => {
  async function register() {
    await request(app).post('/api/auth/register').send(NEW_ACCOUNT);
  }

  it('logs in with the right password, ignoring capital letters and spaces in the email', async () => {
    await register();
    const browser = request.agent(app);

    const res = await browser
      .post('/api/auth/login')
      .send({ email: ' OWNER@blueocean.test ', password: NEW_ACCOUNT.password });

    expect(res.status).toBe(200);
    expect(res.body.agency.name).toBe('Blue Ocean Agency');
    expect((await browser.get('/api/clients')).status).toBe(200);
  });

  it('gives the same answer for a wrong password and for an email with no account', async () => {
    await register();

    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: NEW_ACCOUNT.email, password: 'not the password' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@blueocean.test', password: NEW_ACCOUNT.password });

    for (const res of [wrongPassword, unknownEmail]) {
      expect(res.status).toBe(401);
      expect(res.body.error).toEqual({
        code: 'INVALID_CREDENTIALS',
        message: 'Email or password is incorrect',
      });
      expect(res.headers['set-cookie']).toBeUndefined();
    }
  });

  it('does not trim the password', async () => {
    await register();

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: NEW_ACCOUNT.email, password: ` ${NEW_ACCOUNT.password} ` });

    expect(res.status).toBe(401);
  });

  it('clears the user’s expired sessions', async () => {
    await register();
    await pool.query(`UPDATE sessions SET expires_at = now() - interval '1 minute'`);

    await request(app)
      .post('/api/auth/login')
      .send({ email: NEW_ACCOUNT.email, password: NEW_ACCOUNT.password });

    const { rows } = await pool.query('SELECT 1 FROM sessions WHERE expires_at <= now()');
    expect(rows).toHaveLength(0);
    expect(await count('sessions')).toBe(1);
  });
});

describe('sessions', () => {
  it('ends with logout: the same token no longer works, even if it was copied', async () => {
    const res = await request(app).post('/api/auth/register').send(NEW_ACCOUNT);
    const copiedCookie = `tracker_session=${sessionToken(res)}`;

    const logout = await request(app).post('/api/auth/logout').set('Cookie', copiedCookie);

    expect(logout.status).toBe(204);
    expect(logout.headers['set-cookie']?.[0]).toMatch(/^tracker_session=;/);
    const after = await request(app).get('/api/clients').set('Cookie', copiedCookie);
    expect(after.status).toBe(401);
  });

  it('answers logout without a session with 204 too', async () => {
    const res = await request(app).post('/api/auth/logout');

    expect(res.status).toBe(204);
  });

  it('stops working once it has expired', async () => {
    const browser = await signUp(app);
    await pool.query(`UPDATE sessions SET expires_at = now() - interval '1 second'`);

    const res = await browser.get('/api/clients');

    expect(res.status).toBe(401);
    expect(res.body.error).toEqual({ code: 'UNAUTHENTICATED', message: 'Please log in to continue' });
  });

  it.each([
    ['no cookie', undefined],
    ['an empty cookie', 'tracker_session='],
    ['a made-up token', `tracker_session=${'A'.repeat(43)}`],
  ])('is required for every API route but health and auth: %s gets 401', async (_case, cookie) => {
    // A real client and task exist, so a 401 cannot be a 404 in disguise.
    const owner = await signUp(app);
    const client = await owner.post('/api/clients').send({ name: 'Acme' });
    const task = await owner
      .post(`/api/clients/${client.body.id}/tasks`)
      .send({ title: 'Task', dueDate: '2026-12-31' });
    const c = client.body.id as number;
    const t = task.body.id as number;

    const routes: [string, () => request.Test][] = [
      ['GET /api/auth/me', () => request(app).get('/api/auth/me')],
      ['GET /api/clients', () => request(app).get('/api/clients')],
      ['POST /api/clients', () => request(app).post('/api/clients').send({ name: 'Acme' })],
      ['GET /api/clients/:id', () => request(app).get(`/api/clients/${c}`)],
      ['PATCH /api/clients/:id', () => request(app).patch(`/api/clients/${c}`).send({ name: 'X' })],
      ['POST /api/clients/:id/archive', () => request(app).post(`/api/clients/${c}/archive`)],
      ['GET /api/clients/:id/tasks', () => request(app).get(`/api/clients/${c}/tasks`)],
      [
        'POST /api/clients/:id/tasks',
        () => request(app).post(`/api/clients/${c}/tasks`).send({ title: 'X', dueDate: '2026-12-31' }),
      ],
      ['PATCH /api/tasks/:id', () => request(app).patch(`/api/tasks/${t}`).send({ status: 'done' })],
      ['PUT /api/tasks/:id/dependencies/:id', () => request(app).put(`/api/tasks/${t}/dependencies/${t}`)],
      ['DELETE /api/tasks/:id/dependencies/:id', () => request(app).delete(`/api/tasks/${t}/dependencies/${t}`)],
      ['GET /api/overdue', () => request(app).get('/api/overdue')],
    ];

    for (const [route, send] of routes) {
      const res = await (cookie ? send().set('Cookie', cookie) : send());
      expect(res.status, route).toBe(401);
    }
    const { rows } = await pool.query('SELECT name FROM clients');
    expect(rows).toEqual([{ name: 'Acme' }]);
  });

  it('keeps working for a user who logged in on two browsers after one logs out', async () => {
    const laptop = await signUp(app);
    const me = await laptop.get('/api/auth/me');
    const phone = request.agent(app);
    await phone.post('/api/auth/login').send({ email: me.body.user.email, password: TEST_PASSWORD });

    await laptop.post('/api/auth/logout');

    expect((await laptop.get('/api/clients')).status).toBe(401);
    expect((await phone.get('/api/clients')).status).toBe(200);
  });
});

describe('requests from other websites', () => {
  // Browsers label each request: same-origin (this app's pages), same-site (for example a
  // sibling subdomain, evil.example.com next to app.example.com), or cross-site.

  it('refuses a change sent by another site, or by a sibling subdomain of this one', async () => {
    const browser = await signUp(app);
    const client = await browser.post('/api/clients').send({ name: 'Acme' });

    for (const sentBy of ['same-site', 'cross-site']) {
      const res = await browser
        .post(`/api/clients/${client.body.id}/archive`)
        .set('Sec-Fetch-Site', sentBy);
      expect(res.status, sentBy).toBe(403);
      expect(res.body.error).toEqual({
        code: 'CROSS_ORIGIN',
        message: 'This request must come from the app itself',
      });
    }
    expect((await browser.get(`/api/clients/${client.body.id}`)).status).toBe(200);
  });

  it('accepts a change sent by the app’s own pages', async () => {
    const browser = await signUp(app);
    const client = await browser.post('/api/clients').send({ name: 'Acme' });

    const res = await browser
      .post(`/api/clients/${client.body.id}/archive`)
      .set('Sec-Fetch-Site', 'same-origin');

    expect(res.status).toBe(204);
  });

  it('also guards login, so another site cannot log a visitor into its own account', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ email: 'someone@agency.test', password: TEST_PASSWORD });

    expect(res.status).toBe(403);
  });

  it('lets reads through: another site cannot read the answer anyway', async () => {
    const browser = await signUp(app);

    const res = await browser.get('/api/clients').set('Sec-Fetch-Site', 'cross-site');

    expect(res.status).toBe(200);
  });
});

describe('the session cookie’s Secure flag (HTTPS only)', () => {
  const setCookieFor = async (host: string) => {
    const res = await request(app).post('/api/auth/register').set('Host', host).send(NEW_ACCOUNT);
    expect(res.status).toBe(201);
    return ([] as string[]).concat(res.headers['set-cookie'] ?? [])[0]!;
  };

  it('is set on any real host name, without relying on NODE_ENV', async () => {
    expect(await setCookieFor('tracker.example.com')).toContain('Secure');
  });

  it('is left off on localhost, so development over plain http works in every browser', async () => {
    expect(await setCookieFor('localhost:5173')).not.toContain('Secure');
  });
});
