import type { CookieOptions, Request, Response } from 'express';
import { config } from '../config.js';

const SESSION_COOKIE = 'tracker_session';

const COOKIE_OPTIONS: CookieOptions = {
  // The page's JavaScript cannot read the cookie, so a script injected into the page
  // (cross-site scripting) cannot steal the session.
  httpOnly: true,
  // The browser does not send it with requests that other websites start (a hidden form
  // posting to /api/clients/1/archive), so they cannot act as the user (cross-site request forgery).
  sameSite: 'lax',
  // HTTPS only in production. Off in development, which runs on plain http://localhost.
  secure: config.secureCookies,
  // Only API requests need it.
  path: '/api',
};

export function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(SESSION_COOKIE, token, { ...COOKIE_OPTIONS, expires: expiresAt });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
}

/** The session token the browser sent, if any (cookie-parser fills req.cookies). */
export function readSessionToken(req: Request): string | undefined {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  return typeof token === 'string' && token !== '' ? token : undefined;
}
