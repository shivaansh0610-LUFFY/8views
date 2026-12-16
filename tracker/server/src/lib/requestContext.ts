import type { Request } from 'express';
import type { Account } from '../repos/users.js';
import { UnauthenticatedError } from './errors.js';

/** The logged-in account. Throws 401 if the route was not behind requireAuth. */
export function accountOf(req: Request): Account {
  if (!req.account) throw new UnauthenticatedError();
  return req.account;
}

/**
 * The agency the current request acts for: the logged-in user's agency. Every service call
 * takes it and every SQL query filters by it, so one agency's data can never be read or
 * changed through another agency's request.
 */
export function agencyIdOf(req: Request): number {
  return accountOf(req).agency.id;
}
