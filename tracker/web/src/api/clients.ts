import type { Client, ClientStatus } from '../types';
import { apiRequest } from './http';

export async function listClients(search: string, signal?: AbortSignal): Promise<Client[]> {
  const query = search ? `?search=${encodeURIComponent(search)}` : '';
  const body = await apiRequest<{ items: Client[] }>(`/clients${query}`, { signal });
  return body.items;
}

export function getClient(clientId: string, signal?: AbortSignal): Promise<Client> {
  return apiRequest<Client>(`/clients/${encodeURIComponent(clientId)}`, { signal });
}

export function createClient(input: { name: string; status: ClientStatus }): Promise<Client> {
  return apiRequest<Client>('/clients', { method: 'POST', body: JSON.stringify(input) });
}

export function updateClient(
  clientId: number,
  changes: { name?: string; status?: ClientStatus },
): Promise<Client> {
  return apiRequest<Client>(`/clients/${clientId}`, {
    method: 'PATCH',
    body: JSON.stringify(changes),
  });
}

export async function archiveClient(clientId: number): Promise<void> {
  await apiRequest<null>(`/clients/${clientId}/archive`, { method: 'POST' });
}
