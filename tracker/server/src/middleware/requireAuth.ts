import type { RequestHandler } from 'express';
import { UnauthenticatedError } from '../lib/errors.js';
import { readSessionToken } from '../lib/sessionCookie.js';
import * as authService from '../services/auth.js';

/**
 * Lets the request through only with a valid session, and records whose it is (req.account).
 * From here on, the agency a request acts for comes from the session, and from nowhere else:
 * not the URL, the body or a header the caller could change.
 */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = readSessionToken(req);
  const account = token ? await authService.authenticate(token) : null;
  if (!account) throw new UnauthenticatedError();

  req.account = account;
  next();
};
