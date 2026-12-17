import type { OverduePage } from '../types';
import { apiRequest } from './http';

/**
 * The clients with overdue tasks, worst first. `today` is the browser's own date: overdue
 * depends on the day of the person looking. Later pages must send the same `today` as the
 * first, so the list does not change meaning halfway through, say at midnight.
 */
export function getOverdue(
  options: { today: string; cursor?: string },
  signal?: AbortSignal,
): Promise<OverduePage> {
  const params = new URLSearchParams({ today: options.today });
  if (options.cursor) params.set('cursor', options.cursor);
  return apiRequest<OverduePage>(`/overdue?${params}`, { signal });
}
