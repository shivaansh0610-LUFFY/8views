import { NotFoundError } from '../lib/errors.js';
import * as tasksRepo from '../repos/tasks.js';
import type { Task } from '../repos/tasks.js';
import type { CreateTaskInput, UpdateTaskInput } from '../schemas/tasks.js';
import { getClient } from './clients.js';

/** Throws 404 unless the client exists, belongs to this agency and is not archived. */
async function assertClientIsVisible(agencyId: number, clientId: number): Promise<void> {
  await getClient(agencyId, clientId);
}

export async function listTasks(agencyId: number, clientId: number): Promise<Task[]> {
  await assertClientIsVisible(agencyId, clientId);
  return tasksRepo.listTasksForClient(agencyId, clientId);
}

export async function createTask(
  agencyId: number,
  clientId: number,
  input: CreateTaskInput,
): Promise<Task> {
  await assertClientIsVisible(agencyId, clientId);
  return tasksRepo.insertTask(agencyId, clientId, input);
}

export async function updateTask(
  agencyId: number,
  taskId: number,
  changes: UpdateTaskInput,
): Promise<Task> {
  const task = await tasksRepo.updateTask(agencyId, taskId, changes);
  if (!task) throw new NotFoundError('Task');
  return task;
}
