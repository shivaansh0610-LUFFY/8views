import { withTransaction, type Db } from '../db/transaction.js';
import { findDependencyChain } from '../lib/dependencyGraph.js';
import { ConflictError, NotFoundError, ValidationError } from '../lib/errors.js';
import * as linksRepo from '../repos/taskDependencies.js';
import * as tasksRepo from '../repos/tasks.js';
import type { Task } from '../repos/tasks.js';
import type { CreateTaskInput, TaskStatus, UpdateTaskInput } from '../schemas/tasks.js';
import { getClient } from './clients.js';

/*
 * The dependency rule, in one sentence:
 *
 *   A task that is in progress or done has all the tasks it needs done.
 *
 * Three changes could break it, and each is checked:
 *   1. Starting or finishing a task while a task it needs is not done.  (updateTask)
 *   2. Reopening a done task while a task that needs it has started.     (updateTask)
 *      Otherwise the rule could be dodged in steps: finish A, start B, reopen A.
 *   3. Making a started task need a task that is not done.               (addDependency)
 * And a loop (A needs B, B needs A) would mean neither could ever start.  (addDependency)
 *
 * A task can only need tasks of the same client (an assumption; see docs/task-dependencies.md).
 */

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
  // A new task needs nothing yet, so any status is allowed.
  return tasksRepo.insertTask(agencyId, clientId, input);
}

export async function updateTask(
  agencyId: number,
  taskId: number,
  changes: UpdateTaskInput,
): Promise<Task> {
  return withTransaction(async (db) => {
    const task = await lockForDependencyChange(db, agencyId, taskId);
    if (changes.status !== undefined) {
      await assertStatusAllowed(db, agencyId, task, changes.status);
    }
    return (await tasksRepo.updateTask(db, agencyId, taskId, changes))!;
  });
}

/** Makes task `taskId` need task `dependsOnTaskId`. Adding a link that exists changes nothing. */
export async function addDependency(
  agencyId: number,
  taskId: number,
  dependsOnTaskId: number,
): Promise<Task> {
  return withTransaction(async (db) => {
    const task = await lockForDependencyChange(db, agencyId, taskId);
    if (dependsOnTaskId === taskId) {
      throw new ValidationError('A task cannot depend on itself');
    }

    // Another agency's task is "not found", exactly like a task that does not exist.
    const needed = await tasksRepo.findTask(db, agencyId, dependsOnTaskId);
    if (!needed) throw new NotFoundError('Task');
    if (needed.clientId !== task.clientId) {
      throw new ValidationError('A task can only depend on tasks of the same client');
    }

    // Rule 3.
    if (task.status !== 'todo' && needed.status !== 'done') {
      throw new ConflictError(
        `"${task.title}" has already started, so it cannot wait for "${needed.title}", which is not done`,
        'TASK_ALREADY_STARTED',
      );
    }

    // A loop: "needed" already leads back to "task" (needed needs ... needs task).
    const links = await linksRepo.listLinksForClient(db, agencyId, task.clientId);
    const chain = findDependencyChain(links, needed.id, task.id);
    if (chain) {
      throw new ConflictError(await describeLoop(db, agencyId, [task.id, ...chain]), 'DEPENDENCY_LOOP');
    }

    await linksRepo.insertLink(db, agencyId, task.clientId, { taskId, dependsOnTaskId });
    return (await tasksRepo.findTask(db, agencyId, taskId))!;
  });
}

/**
 * Removes the link, if there is one. No rule to check: needing fewer tasks can never break
 * the rule or create a loop. It still takes the lock, like every other dependency change,
 * so the client cannot be archived halfway through.
 */
export async function removeDependency(
  agencyId: number,
  taskId: number,
  dependsOnTaskId: number,
): Promise<Task> {
  return withTransaction(async (db) => {
    await lockForDependencyChange(db, agencyId, taskId);
    await linksRepo.deleteLink(db, agencyId, { taskId, dependsOnTaskId });
    return (await tasksRepo.findTask(db, agencyId, taskId))!;
  });
}

/**
 * Every change to a task's status or to its dependencies runs in a transaction that first
 * locks the task's client. So two such changes for one client run
 * one after the other, and each sees the other's result. Without it, "A needs B" and
 * "B needs A" sent at the same moment would each find no loop, and both be saved.
 * Returns the task as it is once the lock is held. 404 if it is not this agency's.
 */
async function lockForDependencyChange(db: Db, agencyId: number, taskId: number): Promise<Task> {
  const locked = await tasksRepo.lockClientOfTask(db, agencyId, taskId);
  if (!locked) throw new NotFoundError('Task');
  return (await tasksRepo.findTask(db, agencyId, taskId))!;
}

async function assertStatusAllowed(
  db: Db,
  agencyId: number,
  task: Task,
  status: TaskStatus,
): Promise<void> {
  // Rule 1: in progress or done needs every needed task done.
  if (status !== 'todo') {
    const notDone = await linksRepo.listUnfinishedPrerequisites(db, agencyId, task.id);
    if (notDone.length > 0) {
      const action = status === 'done' ? 'be marked done' : 'start';
      throw new ConflictError(
        `"${task.title}" cannot ${action} until ${quoteList(notDone)} ${notDone.length === 1 ? 'is' : 'are'} done`,
        'WAITING_FOR_TASKS',
      );
    }
  }

  // Rule 2: back to to-do or in progress, while a task that needs it has started.
  if (status !== 'done') {
    const started = await linksRepo.listStartedDependents(db, agencyId, task.id);
    if (started.length > 0) {
      const one = started.length === 1;
      throw new ConflictError(
        `"${task.title}" cannot be reopened: ${quoteList(started)} ${one ? 'needs' : 'need'} it and ` +
          `${one ? 'has' : 'have'} already started. Move ${one ? 'that task' : 'those tasks'} back to To do first`,
        'NEEDED_BY_STARTED_TASKS',
      );
    }
  }
}

/** [A, B, A] → 'That would make a loop: "A" needs "B", and "B" needs "A"' */
async function describeLoop(db: Db, agencyId: number, loop: number[]): Promise<string> {
  const titles = await tasksRepo.findTaskTitles(db, agencyId, loop);
  const steps = loop
    .slice(0, -1)
    .map((taskId, i) => `"${titles.get(taskId)}" needs "${titles.get(loop[i + 1]!)}"`);
  return `That would make a loop: ${steps.slice(0, -1).join(', ')}, and ${steps.at(-1)}`;
}

/** ["A"] → '"A"'; ["A", "B"] → '"A" and "B"'; more than 3 → '"A", "B", "C" and 2 more'. */
function quoteList(titles: string[]): string {
  const shown = titles.slice(0, 3).map((title) => `"${title}"`);
  const hidden = titles.length - shown.length;
  if (hidden > 0) return `${shown.join(', ')} and ${hidden} more`;
  if (shown.length === 1) return shown[0]!;
  return `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
}
