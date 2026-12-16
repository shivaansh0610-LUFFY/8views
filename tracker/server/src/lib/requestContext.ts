import type { Request } from 'express';
import { AppError } from './errors.js';

/**
 * The agency the current request acts for. Every service call takes it, and every SQL
 * query filters by it, so one agency's data can never be read through another's request.
 */
export function agencyIdOf(req: Request): number {
  if (req.agencyId === undefined) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Please log in to continue');
  }
  return req.agencyId;
}
