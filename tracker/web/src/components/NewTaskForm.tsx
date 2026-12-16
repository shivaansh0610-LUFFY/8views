import { useState, type FormEvent } from 'react';
import { createTask } from '../api/tasks';
import type { Task } from '../types';
import { FormError } from './states';

export function NewTaskForm({
  clientId,
  onCreated,
}: {
  clientId: number;
  onCreated: (task: Task) => void;
}) {
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    setError(null);
    try {
      const task = await createTask(clientId, { title, dueDate });
      setTitle('');
      setDueDate('');
      onCreated(task);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="card form-row" onSubmit={handleSubmit} aria-label="Add a task">
      <input
        className="input grow"
        placeholder="New task"
        aria-label="Task title"
        value={title}
        maxLength={200}
        onChange={(event) => setTitle(event.target.value)}
      />
      <input
        type="date"
        className="input"
        aria-label="Due date"
        value={dueDate}
        onChange={(event) => setDueDate(event.target.value)}
      />
      <button type="submit" className="button" disabled={saving}>
        {saving ? 'Adding…' : 'Add task'}
      </button>
      <FormError message={error} />
    </form>
  );
}
