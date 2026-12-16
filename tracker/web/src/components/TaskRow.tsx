import { useState } from 'react';
import { updateTaskStatus } from '../api/tasks';
import { formatDueDate, isOverdue } from '../lib/dates';
import { TASK_STATUS_LABELS, type Task, type TaskStatus } from '../types';

const STATUSES = Object.keys(TASK_STATUS_LABELS) as TaskStatus[];

export function TaskRow({ task, onUpdated }: { task: Task; onUpdated: (task: Task) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function changeStatus(status: TaskStatus) {
    setSaving(true);
    setError(null);
    try {
      onUpdated(await updateTaskStatus(task.id, status));
    } catch (err) {
      // The select is controlled by task.status, so it snaps back to the saved value.
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const overdue = isOverdue(task.dueDate, task.status === 'done');

  return (
    <li className="list-row">
      <div className="grow">
        <div className={task.status === 'done' ? 'list-title done' : 'list-title'}>{task.title}</div>
        <div className="muted small">
          Due {formatDueDate(task.dueDate)}
          {overdue && <span className="tag-overdue">Overdue</span>}
        </div>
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
        onChange={(event) => changeStatus(event.target.value as TaskStatus)}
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
