import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors.js';

// Requests that only read. Everything else (POST, PUT, PATCH, DELETE) changes data.
const READ_ONLY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Refuses a request that changes data unless the browser says one of this app's own pages
 * sent it (protection against cross-site request forgery).
 *
 * SameSite=Lax on the session cookie already stops other *sites* from sending it. But
 * "same site" means the same registered domain, so a page on a sibling subdomain
 * (evil.example.com next to app.example.com) still gets the cookie sent along.
 *
 * Browsers label every request with a Sec-Fetch-Site header: "same-origin" when a page of
 * this app sent it, "same-site" or "cross-site" when another page did. Pages cannot change it.
 * (Comparing the Origin header with Host does not work: proxies, including the development
 * one, rewrite Host.)
 *
 * No label means the request did not come from a current browser (curl, scripts, tests, or
 * browsers from before 2023); those are left to SameSite.
 */
export const rejectCrossOriginWrites: RequestHandler = (req, _res, next) => {
  if (READ_ONLY_METHODS.has(req.method)) return next();

  const sentBy = req.get('sec-fetch-site');
  if (sentBy === undefined || sentBy === 'same-origin') return next();

  throw new AppError(403, 'CROSS_ORIGIN', 'This request must come from the app itself');
};
