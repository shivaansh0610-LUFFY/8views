import { decodeCursor, encodeCursor } from '../lib/cursor.js';
import { NotFoundError } from '../lib/errors.js';
import * as clientsRepo from '../repos/clients.js';
import type { Client } from '../repos/clients.js';
import type { CreateClientInput, ListClientsQuery, UpdateClientInput } from '../schemas/clients.js';

export type ClientPage = {
  items: Client[];
  /** Pass back as `cursor` to get the next page; null on the last page. */
  nextCursor: string | null;
};

export async function listClients(agencyId: number, query: ListClientsQuery): Promise<ClientPage> {
  // `cursor=` (empty) is a broken cursor, not "start from the top": check it like any other.
  const after = query.cursor !== undefined ? decodeCursor(query.cursor) : undefined;

  // Ask for one row more than the page size: if it comes back, there is a next page.
  // This avoids a separate COUNT(*), which would read every matching row.
  const rows = await clientsRepo.listClients(agencyId, {
    search: query.search,
    after,
    limit: query.limit + 1,
  });

  const pageRows = rows.slice(0, query.limit);
  const lastRow = pageRows.at(-1);
  const hasNextPage = rows.length > query.limit;

  return {
    items: pageRows.map(({ sortKey: _sortKey, ...client }) => client),
    nextCursor:
      hasNextPage && lastRow ? encodeCursor({ sortKey: lastRow.sortKey, id: lastRow.id }) : null,
  };
}

/** The client, if it exists, belongs to this agency and is not archived. Otherwise 404. */
export async function getClient(agencyId: number, clientId: number): Promise<Client> {
  const client = await clientsRepo.findClient(agencyId, clientId);
  if (!client) throw new NotFoundError('Client');
  return client;
}

export function createClient(agencyId: number, input: CreateClientInput): Promise<Client> {
  return clientsRepo.insertClient(agencyId, input);
}

export async function updateClient(
  agencyId: number,
  clientId: number,
  changes: UpdateClientInput,
): Promise<Client> {
  const client = await clientsRepo.updateClient(agencyId, clientId, changes);
  if (!client) throw new NotFoundError('Client');
  return client;
}

export async function archiveClient(agencyId: number, clientId: number): Promise<void> {
  const archived = await clientsRepo.archiveClient(agencyId, clientId);
  if (!archived) throw new NotFoundError('Client');
}
