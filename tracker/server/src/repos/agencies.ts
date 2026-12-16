import type { Db } from '../db/transaction.js';

export type Agency = { id: number; name: string };

export async function insertAgency(db: Db, name: string): Promise<Agency> {
  const { rows } = await db.query<Agency>(
    'INSERT INTO agencies (name) VALUES ($1) RETURNING id, name',
    [name],
  );
  return rows[0]!;
}
