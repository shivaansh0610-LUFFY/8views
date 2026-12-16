import { Router } from 'express';
import { accountOf } from '../lib/requestContext.js';
import { clearSessionCookie, readSessionToken, setSessionCookie } from '../lib/sessionCookie.js';
import { parseInput } from '../lib/validation.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { logInSchema, registerSchema } from '../schemas/auth.js';
import * as authService from '../services/auth.js';

export const authRouter = Router();

// Creates a new agency and its first user, then logs in: 201 with the account.
authRouter.post('/register', async (req, res) => {
  const input = parseInput(registerSchema, req.body ?? {});
  const { account, session } = await authService.register(input);
  setSessionCookie(res, session.token, session.expiresAt);
  res.status(201).json(account);
});

authRouter.post('/login', async (req, res) => {
  const input = parseInput(logInSchema, req.body ?? {});
  const { account, session } = await authService.logIn(input);
  setSessionCookie(res, session.token, session.expiresAt);
  res.json(account);
});

// Ends the session on the server too, so the token stops working even if it was copied.
authRouter.post('/logout', async (req, res) => {
  const token = readSessionToken(req);
  if (token) await authService.logOut(token);
  clearSessionCookie(res);
  res.status(204).end();
});

// Who is logged in: the web app calls this when it starts. 401 when nobody is.
authRouter.get('/me', requireAuth, (req, res) => {
  res.json(accountOf(req));
});
