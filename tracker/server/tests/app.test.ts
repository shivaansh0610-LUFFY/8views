import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { signUp } from './helpers.js';

const app = createApp();

describe('app basics', () => {
  it('reports healthy when the database is reachable', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'ok' });
  });

  it('answers unknown routes with a JSON 404, not an HTML page', async () => {
    const browser = await signUp(app);

    const res = await browser.get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('asks for a login before saying whether an API route exists', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(401);
  });

  it('rejects a malformed JSON body with a clear 400', async () => {
    const res = await request(app)
      .post('/api/anything')
      .set('Content-Type', 'application/json')
      .send('{"name": ');

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({
      code: 'INVALID_JSON',
      message: 'Request body is not valid JSON',
    });
  });
});
