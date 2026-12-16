import { describe, expect, it } from 'vitest';
import type { Task } from '../types';
import { isWaiting, neededTasks, tasksToOffer } from './dependencies';

const task = (id: number, status: Task['status'], dependsOn: number[] = []): Task => ({
  id,
  clientId: 1,
  title: `Task ${id}`,
  dueDate: '2026-12-31',
  status,
  dependsOn,
  createdAt: '',
  updatedAt: '',
});

describe('task dependencies in the list', () => {
  const brief = task(1, 'done');
  const call = task(2, 'todo');
  const design = task(3, 'todo', [1, 2]);
  const all = [brief, call, design];

  it('finds the tasks a task needs', () => {
    expect(neededTasks(design, all)).toEqual([brief, call]);
  });

  it('offers every other task the task does not need yet, never itself', () => {
    expect(tasksToOffer(design, all)).toEqual([]);
    expect(tasksToOffer(brief, all)).toEqual([call, design]);
  });

  it('marks a task to do as waiting while a task it needs is not done', () => {
    expect(isWaiting(design, all)).toBe(true);
    expect(isWaiting(design, [brief, { ...call, status: 'done' }, design])).toBe(false);
    expect(isWaiting(brief, all)).toBe(false);
  });
});
