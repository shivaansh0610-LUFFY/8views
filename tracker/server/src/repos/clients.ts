import { pool } from '../db/pool.js';
import { escapeLike } from '../lib/sql.js';
import type { ClientStatus, CreateClientInput, UpdateClientInput } from '../schemas/clients.js';

export type Client = {
  id: number;
  name: string;
  status: ClientStatus;
  createdAt: Date;
  updatedAt: Date;
};

// Every query below filters by agency_id AND hides archived clients (archived_at IS NULL).
const CLIENT_COLUMNS = `id, name, status, created_at AS "createdAt", updated_at AS "updatedAt"`;

/** Non-archived clients, A to Z ignoring case; optionally only names containing `search`. */
export async function listClients(agencyId: number, search?: string): Promise<Client[]> {
  const params: unknown[] = [agencyId];
  let searchCondition = '';
  if (search) {
    params.push(`%${escapeLike(search)}%`);
    searchCondition = 'AND name ILIKE $2';
  }

  const { rows } = await pool.query<Client>(
    `SELECT ${CLIENT_COLUMNS}
       FROM clients
      WHERE agency_id = $1 AND archived_at IS NULL ${searchCondition}
      ORDER BY lower(name), id`,
    params,
  );
  return rows;
}

export async function findClient(agencyId: number, clientId: number): Promise<Client | null> {
  const { rows } = await pool.query<Client>(
    `SELECT ${CLIENT_COLUMNS}
       FROM clients
      WHERE id = $1 AND agency_id = $2 AND archived_at IS NULL`,
    [clientId, agencyId],
  );
  return rows[0] ?? null;
}

export async function insertClient(agencyId: number, input: CreateClientInput): Promise<Client> {
  const { rows } = await pool.query<Client>(
    `INSERT INTO clients (agency_id, name, status)
     VALUES ($1, $2, $3)
     RETURNING ${CLIENT_COLUMNS}`,
    [agencyId, input.name, input.status],
  );
  return rows[0]!;
}

/** Changes only the fields that were sent (COALESCE keeps the old value for the others). */
export async function updateClient(
  agencyId: number,
  clientId: number,
  changes: UpdateClientInput,
): Promise<Client | null> {
  const { rows } = await pool.query<Client>(
    `UPDATE clients
        SET name       = COALESCE($3, name),
            status     = COALESCE($4, status),
            updated_at = now()
      WHERE id = $1 AND agency_id = $2 AND archived_at IS NULL
      RETURNING ${CLIENT_COLUMNS}`,
    [clientId, agencyId, changes.name ?? null, changes.status ?? null],
  );
  return rows[0] ?? null;
}

/** Hides the client by stamping archived_at; the row and its tasks stay in the database. */
export async function archiveClient(agencyId: number, clientId: number): Promise<boolean> {
  const { rowCount } = await pool.query(
    `UPDATE clients
        SET archived_at = now(), updated_at = now()
      WHERE id = $1 AND agency_id = $2 AND archived_at IS NULL`,
    [clientId, agencyId],
  );
  return rowCount === 1;
}
