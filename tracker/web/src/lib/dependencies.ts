import type { Task } from '../types';

/** The tasks `task` needs, in the list's order. */
export function neededTasks(task: Task, tasks: Task[]): Task[] {
  return tasks.filter((other) => task.dependsOn.includes(other.id));
}

/**
 * The tasks to offer in "Needs…": the client's other tasks that `task` does not need yet.
 * Loops and started tasks are not filtered out here: the server decides, and its message
 * says why it refused.
 */
export function tasksToOffer(task: Task, tasks: Task[]): Task[] {
  return tasks.filter((other) => other.id !== task.id && !task.dependsOn.includes(other.id));
}

/** True for a task still to do that needs a task which is not done yet. */
export function isWaiting(task: Task, tasks: Task[]): boolean {
  return task.status === 'todo' && neededTasks(task, tasks).some((needed) => needed.status !== 'done');
}
