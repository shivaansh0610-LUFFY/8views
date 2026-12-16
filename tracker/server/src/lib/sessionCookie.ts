import type { CookieOptions, Request, Response } from 'express';
import { config } from '../config.js';

const SESSION_COOKIE = 'tracker_session';

const COOKIE_OPTIONS: CookieOptions = {
  // The page's JavaScript cannot read the cookie, so a script injected into the page
  // (cross-site scripting) cannot steal the session.
  httpOnly: true,
  // The browser does not send it with requests that other websites start (a hidden form
  // posting to /api/clients/1/archive). Sibling subdomains count as the same site, so
  // middleware/sameOrigin.ts covers those.
  sameSite: 'lax',
  // Only API requests need it.
  path: '/api',
};

// Where development happens: plain http://localhost, where an HTTPS-only cookie would not work
// in every browser. Express gives IPv6 hosts in brackets.
const THIS_MACHINE = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * HTTPS-only (Secure) everywhere except development on this machine. Production does not
 * depend on someone remembering NODE_ENV=production: any other host name gets Secure.
 */
function isSecure(req: Request): boolean {
  return config.isProduction || !THIS_MACHINE.has(req.hostname);
}

export function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(SESSION_COOKIE, token, { ...COOKIE_OPTIONS, secure: isSecure(res.req), expires: expiresAt });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { ...COOKIE_OPTIONS, secure: isSecure(res.req) });
}

/** The session token the browser sent, if any (cookie-parser fills req.cookies). */
export function readSessionToken(req: Request): string | undefined {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  return typeof token === 'string' && token !== '' ? token : undefined;
}
