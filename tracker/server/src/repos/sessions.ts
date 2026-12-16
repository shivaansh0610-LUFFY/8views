import { pool } from '../db/pool.js';
import type { Db } from '../db/transaction.js';
import { ACCOUNT_COLUMNS, toAccount, type Account, type AccountRow } from './users.js';

export async function insertSession(
  db: Db,
  session: { tokenHash: string; userId: number; expiresAt: Date },
): Promise<void> {
  await db.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
    session.tokenHash,
    session.userId,
    session.expiresAt,
  ]);
}

/** The account of a session that exists and has not expired; otherwise null. */
export async function findAccountBySession(tokenHash: string): Promise<Account | null> {
  const { rows } = await pool.query<AccountRow>(
    `SELECT ${ACCOUNT_COLUMNS}
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN agencies a ON a.id = u.agency_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  );
  return rows[0] ? toAccount(rows[0]) : null;
}

export async function deleteSession(tokenHash: string): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
}

/** Expired sessions can never be used again; this keeps the table from growing forever. */
export async function deleteExpiredSessions(userId: number): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE user_id = $1 AND expires_at <= now()', [userId]);
}
