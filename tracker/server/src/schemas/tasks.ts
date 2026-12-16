import { z } from 'zod';
import { isRealCalendarDate } from '../lib/dates.js';

export const TASK_STATUSES = ['todo', 'in_progress', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

const MAX_TITLE_LENGTH = 200;

const taskTitle = z
  .string({ error: (issue) => (issue.input === undefined ? 'Title is required' : 'Title must be text') })
  .trim()
  .min(1, 'Title cannot be empty')
  .max(MAX_TITLE_LENGTH, `Title must be ${MAX_TITLE_LENGTH} characters or fewer`);

// One check for both the format and the calendar: zod runs every check even after one
// fails, so two separate checks would report two errors for a single bad value.
// An empty string is what a browser date field sends when left blank, so it means "missing".
const dueDate = z
  .string({ error: (issue) => (issue.input === undefined ? 'Due date is required' : 'Due date must be text') })
  .refine(isRealCalendarDate, {
    error: (issue) =>
      issue.input === ''
        ? 'Due date is required'
        : 'Due date must be a real date in YYYY-MM-DD format, for example 2026-12-31',
  });

const taskStatus = z.enum(TASK_STATUSES, {
  error: 'Status must be "todo", "in_progress" or "done"',
});

export const createTaskSchema = z.strictObject({
  title: taskTitle,
  dueDate,
  status: taskStatus.default('todo'),
});

export const updateTaskSchema = z
  .strictObject({
    title: taskTitle.optional(),
    dueDate: dueDate.optional(),
    status: taskStatus.optional(),
  })
  .refine(
    (changes) =>
      changes.title !== undefined || changes.dueDate !== undefined || changes.status !== undefined,
    { error: 'Send at least one field to change: title, dueDate or status' },
  );

export type CreateTaskInput = z.output<typeof createTaskSchema>;
export type UpdateTaskInput = z.output<typeof updateTaskSchema>;
