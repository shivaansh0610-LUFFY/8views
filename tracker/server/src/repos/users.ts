import { pool } from '../db/pool.js';
import type { Db } from '../db/transaction.js';

export type User = { id: number; agencyId: number; email: string };

/** A logged-in user and their agency: the agency is what every request of theirs acts for. */
export type Account = {
  user: { id: number; email: string };
  agency: { id: number; name: string };
};

/** Returns null if an account with this email already exists (any capital letters). */
export async function insertUser(
  db: Db,
  input: { agencyId: number; email: string; passwordHash: string },
): Promise<User | null> {
  try {
    const { rows } = await db.query<User>(
      `INSERT INTO users (agency_id, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, agency_id AS "agencyId", email`,
      [input.agencyId, input.email, input.passwordHash],
    );
    return rows[0]!;
  } catch (err) {
    // The unique index decides, not an earlier "is this email taken?" check: two sign-ups
    // with the same email at the same moment would both pass such a check.
    if (isUniqueViolation(err, 'users_email_idx')) return null;
    throw err;
  }
}

/** For logging in: the account with this email (any capital letters) and its password hash. */
export async function findAccountByEmail(
  email: string,
): Promise<{ account: Account; passwordHash: string } | null> {
  const { rows } = await pool.query<AccountRow & { passwordHash: string }>(
    `SELECT ${ACCOUNT_COLUMNS}, u.password_hash AS "passwordHash"
       FROM users u
       JOIN agencies a ON a.id = u.agency_id
      WHERE lower(u.email) = lower($1)`,
    [email],
  );
  const row = rows[0];
  return row ? { account: toAccount(row), passwordHash: row.passwordHash } : null;
}

/** Columns for toAccount, from users AS u joined to agencies AS a. */
export const ACCOUNT_COLUMNS = `u.id AS "userId", u.email, a.id AS "agencyId", a.name AS "agencyName"`;

export type AccountRow = { userId: number; email: string; agencyId: number; agencyName: string };

export function toAccount(row: AccountRow): Account {
  return {
    user: { id: row.userId, email: row.email },
    agency: { id: row.agencyId, name: row.agencyName },
  };
}

function isUniqueViolation(err: unknown, constraint: string): boolean {
  const { code, constraint: violated } = err as { code?: string; constraint?: string };
  return code === '23505' && violated === constraint;
}
