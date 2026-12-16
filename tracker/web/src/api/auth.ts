import type { Account } from '../types';
import { apiRequest } from './http';

// The session itself is an httpOnly cookie that the browser sends by itself: this code
// never sees or stores the token.

export function getAccount(signal?: AbortSignal): Promise<Account> {
  return apiRequest<Account>('/auth/me', { signal });
}

export function logIn(input: { email: string; password: string }): Promise<Account> {
  return apiRequest<Account>('/auth/login', { method: 'POST', body: JSON.stringify(input) });
}

export function register(input: {
  agencyName: string;
  email: string;
  password: string;
}): Promise<Account> {
  return apiRequest<Account>('/auth/register', { method: 'POST', body: JSON.stringify(input) });
}

export async function logOut(): Promise<void> {
  await apiRequest<null>('/auth/logout', { method: 'POST' });
}
