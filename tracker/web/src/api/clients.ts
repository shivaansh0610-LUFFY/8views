import type { Client, ClientPage, ClientStatus } from '../types';
import { apiRequest } from './http';

export function listClients(
  options: { search: string; cursor?: string },
  signal?: AbortSignal,
): Promise<ClientPage> {
  const params = new URLSearchParams();
  if (options.search) params.set('search', options.search);
  if (options.cursor) params.set('cursor', options.cursor);
  const query = params.toString();
  return apiRequest<ClientPage>(`/clients${query ? `?${query}` : ''}`, { signal });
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
