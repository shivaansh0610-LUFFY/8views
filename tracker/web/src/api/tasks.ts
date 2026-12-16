import type { Task, TaskStatus } from '../types';
import { apiRequest } from './http';

export async function listTasks(clientId: string, signal?: AbortSignal): Promise<Task[]> {
  const body = await apiRequest<{ items: Task[] }>(
    `/clients/${encodeURIComponent(clientId)}/tasks`,
    { signal },
  );
  return body.items;
}

export function createTask(
  clientId: number,
  input: { title: string; dueDate: string },
): Promise<Task> {
  return apiRequest<Task>(`/clients/${clientId}/tasks`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateTaskStatus(taskId: number, status: TaskStatus): Promise<Task> {
  return apiRequest<Task>(`/tasks/${taskId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

/** Makes task `taskId` need task `dependsOnTaskId`. The server refuses loops (409). */
export function addDependency(taskId: number, dependsOnTaskId: number): Promise<Task> {
  return apiRequest<Task>(`/tasks/${taskId}/dependencies/${dependsOnTaskId}`, { method: 'PUT' });
}

export function removeDependency(taskId: number, dependsOnTaskId: number): Promise<Task> {
  return apiRequest<Task>(`/tasks/${taskId}/dependencies/${dependsOnTaskId}`, { method: 'DELETE' });
}
