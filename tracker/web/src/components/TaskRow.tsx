import { useState } from 'react';
import { addDependency, removeDependency, updateTaskStatus } from '../api/tasks';
import { formatDueDate, isOverdue } from '../lib/dates';
import { isWaiting, neededTasks, tasksToOffer } from '../lib/dependencies';
import { TASK_STATUS_LABELS, type Task, type TaskStatus } from '../types';

const STATUSES = Object.keys(TASK_STATUS_LABELS) as TaskStatus[];

/**
 * One task: title, due date, status, and the tasks it needs. `tasks` is the client's whole
 * task list, to show the titles and statuses of the tasks this one needs.
 *
 * The rules (cannot start until needed tasks are done, no loops) live on the server; when
 * it refuses a change, its message is shown under the task.
 */
export function TaskRow({
  task,
  tasks,
  onUpdated,
}: {
  task: Task;
  tasks: Task[];
  onUpdated: (task: Task) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(change: () => Promise<Task>) {
    setSaving(true);
    setError(null);
    try {
      onUpdated(await change());
    } catch (err) {
      // The selects are controlled by `task`, so they snap back to the saved values.
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const overdue = isOverdue(task.dueDate, task.status === 'done');
  const needed = neededTasks(task, tasks);
  const offered = tasksToOffer(task, tasks);

  return (
    <li className="list-row task-row">
      <div className="grow">
        <div className={task.status === 'done' ? 'list-title done' : 'list-title'}>{task.title}</div>
        <div className="muted small">
          Due {formatDueDate(task.dueDate)}
          {overdue && <span className="tag-overdue">Overdue</span>}
          {isWaiting(task, tasks) && <span className="tag-waiting">Waiting</span>}
        </div>

        {(needed.length > 0 || offered.length > 0) && (
          <div className="needs">
            {needed.length > 0 && <span className="muted small">Needs:</span>}
            {needed.map((other) => (
              <span key={other.id} className={other.status === 'done' ? 'chip chip-done' : 'chip'}>
                {other.status === 'done' && <span aria-label="done">✓ </span>}
                {other.title}
                <button
                  type="button"
                  className="chip-remove"
                  aria-label={`Remove: ${task.title} needs ${other.title}`}
                  disabled={saving}
                  onClick={() => save(() => removeDependency(task.id, other.id))}
                >
                  ×
                </button>
              </span>
            ))}
            {offered.length > 0 && (
              <select
                className="input input-small"
                aria-label={`Add a task that ${task.title} needs`}
                value=""
                disabled={saving}
                onChange={(event) => {
                  const neededId = Number(event.target.value);
                  if (neededId) void save(() => addDependency(task.id, neededId));
                }}
              >
                <option value="">+ Needs…</option>
                {offered.map((other) => (
                  <option key={other.id} value={other.id}>
                    {other.title}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <select
        className={`input status-select status-${task.status}`}
        aria-label={`Status of ${task.title}`}
        value={task.status}
        disabled={saving}
        onChange={(event) => save(() => updateTaskStatus(task.id, event.target.value as TaskStatus))}
      >
        {STATUSES.map((status) => (
          <option key={status} value={status}>
            {TASK_STATUS_LABELS[status]}
          </option>
        ))}
      </select>
    </li>
  );
}
