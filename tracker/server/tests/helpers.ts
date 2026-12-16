import type { Express } from 'express';
import request from 'supertest';
import { expect } from 'vitest';

/** A test client that keeps cookies between requests, like a browser does. */
export type Browser = ReturnType<typeof request.agent>;

export const TEST_PASSWORD = 'correct horse battery';

let accountsCreated = 0;

/**
 * Creates a new agency with one user and returns a "browser" logged in as that user.
 * Each call is a different agency, so two calls give two agencies that must not see each other.
 */
export async function signUp(app: Express, agencyName = 'Test Agency'): Promise<Browser> {
  accountsCreated += 1;
  const browser = request.agent(app);
  const res = await browser.post('/api/auth/register').send({
    agencyName,
    email: `user${accountsCreated}@agency.test`,
    password: TEST_PASSWORD,
  });
  expect(res.status).toBe(201);
  return browser;
}
