import { createHash, randomBytes } from 'node:crypto';
import { pool } from '../db/pool.js';
import { withTransaction, type Db } from '../db/transaction.js';
import { AppError, ConflictError } from '../lib/errors.js';
import { hashPassword, verifyPassword } from '../lib/passwords.js';
import * as agenciesRepo from '../repos/agencies.js';
import * as sessionsRepo from '../repos/sessions.js';
import * as usersRepo from '../repos/users.js';
import type { Account } from '../repos/users.js';
import type { LogInInput, RegisterInput } from '../schemas/auth.js';

export type { Account };

const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000; // 7 days, then log in again

/** What the browser keeps (in a cookie) to prove who it is on later requests. */
export type NewSession = { token: string; expiresAt: Date };

type SignedIn = { account: Account; session: NewSession };

/** Creates a new agency and its first user, and logs that user in. */
export async function register(input: RegisterInput): Promise<SignedIn> {
  const passwordHash = await hashPassword(input.password);

  // One transaction: if the email is taken, the new agency is not left behind either.
  return withTransaction(async (db) => {
    const agency = await agenciesRepo.insertAgency(db, input.agencyName);
    const user = await usersRepo.insertUser(db, {
      agencyId: agency.id,
      email: input.email,
      passwordHash,
    });
    if (!user) {
      throw new ConflictError(
        'An account with this email already exists. Log in instead.',
        'EMAIL_TAKEN',
      );
    }

    const account: Account = { user: { id: user.id, email: user.email }, agency };
    return { account, session: await startSession(db, user.id) };
  });
}

export async function logIn(input: LogInInput): Promise<SignedIn> {
  const found = await usersRepo.findAccountByEmail(input.email);
  const passwordMatches =
    found !== null && (await verifyPassword(input.password, found.passwordHash));
  // The same answer for an unknown email and for a wrong password.
  if (!found || !passwordMatches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
  }

  await sessionsRepo.deleteExpiredSessions(found.account.user.id);
  return { account: found.account, session: await startSession(pool, found.account.user.id) };
}

export async function logOut(token: string): Promise<void> {
  await sessionsRepo.deleteSession(hashToken(token));
}

/** The account a session token belongs to, or null if it is unknown or expired. */
export function authenticate(token: string): Promise<Account | null> {
  return sessionsRepo.findAccountBySession(hashToken(token));
}

async function startSession(db: Db, userId: number): Promise<NewSession> {
  // 256 random bits: impossible to guess, so the token needs no signature or other secret.
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);
  await sessionsRepo.insertSession(db, { tokenHash: hashToken(token), userId, expiresAt });
  return { token, expiresAt };
}

/**
 * The database stores this hash, never the token itself. A fast hash (SHA-256) is enough
 * here, unlike for passwords: a random 256-bit token cannot be found by trying guesses.
 */
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
