import { pool } from '../db/pool.js';
import type { ClientCursor } from '../lib/cursor.js';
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

export type ClientListOptions = {
  search?: string;
  /** Start after this position (from the previous page's last row). */
  after?: ClientCursor;
  limit: number;
};

/** A listed client plus its sort key, which the next page's cursor is built from. */
export type ClientListRow = Client & { sortKey: string };

/**
 * The client-list query: non-archived clients, A to Z ignoring case, id breaking ties.
 * Exported so the benchmark script measures exactly this SQL.
 *
 * The sort key is lower(name) computed BY POSTGRES and returned with each row. Lower-casing
 * in JavaScript instead could differ from Postgres for some letters, and the cursor would
 * then skip or repeat clients.
 */
export function buildListClientsQuery(agencyId: number, options: ClientListOptions) {
  const values: unknown[] = [agencyId];
  const conditions = ['agency_id = $1', 'archived_at IS NULL'];

  if (options.search) {
    values.push(`%${escapeLike(options.search)}%`);
    conditions.push(`name ILIKE $${values.length}`);
  }
  if (options.after) {
    values.push(options.after.sortKey, options.after.id);
    // Row comparison: (a, b) > (x, y) means a > x, or a = x and b > y. Same order as ORDER BY.
    conditions.push(`(lower(name), id) > ($${values.length - 1}::text, $${values.length}::int)`);
  }
  values.push(options.limit);

  return {
    text: `SELECT ${CLIENT_COLUMNS}, lower(name) AS "sortKey"
             FROM clients
            WHERE ${conditions.join(' AND ')}
            ORDER BY lower(name), id
            LIMIT $${values.length}`,
    values,
  };
}

export async function listClients(
  agencyId: number,
  options: ClientListOptions,
): Promise<ClientListRow[]> {
  const { rows } = await pool.query<ClientListRow>(buildListClientsQuery(agencyId, options));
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
