import { NotFoundError } from '../lib/errors.js';
import * as clientsRepo from '../repos/clients.js';
import type { Client } from '../repos/clients.js';
import type { CreateClientInput, UpdateClientInput } from '../schemas/clients.js';

export function listClients(agencyId: number, search?: string): Promise<Client[]> {
  return clientsRepo.listClients(agencyId, search);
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
