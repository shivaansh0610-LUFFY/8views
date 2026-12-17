import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { archiveClient, getClient } from '../api/clients';
import { ApiError } from '../api/http';
import { listTasks } from '../api/tasks';
import { ClientEditForm } from '../components/ClientEditForm';
import { NewTaskForm } from '../components/NewTaskForm';
import { EmptyState, ErrorState, FormError, LoadingState } from '../components/states';
import { ClientStatusBadge } from '../components/StatusBadge';
import { TaskRow } from '../components/TaskRow';
import { useAsync } from '../hooks/useAsync';
import type { Client, Task } from '../types';

type BackLink = { url: string; label: string };

/**
 * Where the back link goes: the list the user came from. The lists' links say so in
 * location.state: the overdue list, or the client list with its search. Without it, such as
 * after opening a link to this page directly, it is the whole client list.
 */
function useBackLink(): BackLink {
  const state = useLocation().state as { from?: unknown; listSearch?: unknown } | null;
  if (state?.from === 'overdue') return { url: '/overdue', label: 'Overdue' };

  const listSearch = state?.listSearch;
  const url =
    typeof listSearch === 'string' && listSearch ? `/?${new URLSearchParams({ q: listSearch })}` : '/';
  return { url, label: 'All clients' };
}

export function ClientPage() {
  const clientId = useParams().clientId ?? '';
  const client = useAsync((signal) => getClient(clientId, signal), [clientId]);
  const back = useBackLink();

  return (
    <section>
      <Link to={back.url} className="back-link">
        ← {back.label}
      </Link>

      {client.state.status === 'loading' && <LoadingState label="Loading client…" />}

      {client.state.status === 'error' &&
        (client.state.error instanceof ApiError && client.state.error.status === 404 ? (
          <EmptyState>This client does not exist or has been archived.</EmptyState>
        ) : (
          <ErrorState message={client.state.error.message} onRetry={client.retry} />
        ))}

      {client.state.status === 'success' && (
        <>
          <ClientDetails
            client={client.state.data}
            listUrl={back.url}
            onUpdated={(updated) => client.setData(() => updated)}
          />
          <TasksSection clientId={client.state.data.id} />
        </>
      )}
    </section>
  );
}

function ClientDetails({
  client,
  listUrl,
  onUpdated,
}: {
  client: Client;
  listUrl: string;
  onUpdated: (client: Client) => void;
}) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleArchive() {
    if (!window.confirm(`Archive “${client.name}”? It will be hidden from the client list.`)) return;

    setArchiving(true);
    setError(null);
    try {
      await archiveClient(client.id);
      navigate(listUrl);
    } catch (err) {
      setError((err as Error).message);
      setArchiving(false);
    }
  }

  if (editing) {
    return (
      <ClientEditForm
        client={client}
        onCancel={() => setEditing(false)}
        onSaved={(updated) => {
          onUpdated(updated);
          setEditing(false);
        }}
      />
    );
  }

  return (
    <div className="section-header">
      <div className="title-with-badge">
        <h2>{client.name}</h2>
        <ClientStatusBadge status={client.status} />
      </div>
      <div className="actions">
        <button type="button" className="button button-secondary" onClick={() => setEditing(true)}>
          Edit
        </button>
        <button
          type="button"
          className="button button-danger"
          onClick={handleArchive}
          disabled={archiving}
        >
          {archiving ? 'Archiving…' : 'Archive'}
        </button>
      </div>
      <FormError message={error} />
    </div>
  );
}

function TasksSection({ clientId }: { clientId: number }) {
  const tasks = useAsync((signal) => listTasks(String(clientId), signal), [clientId]);

  const replaceTask = (updated: Task) =>
    tasks.setData((current) => current.map((task) => (task.id === updated.id ? updated : task)));

  return (
    <>
      <h3>Tasks</h3>
      <NewTaskForm clientId={clientId} onCreated={tasks.refresh} />

      {tasks.state.status === 'loading' && <LoadingState label="Loading tasks…" />}
      {tasks.state.status === 'error' && (
        <ErrorState message={tasks.state.error.message} onRetry={tasks.retry} />
      )}
      {tasks.state.status === 'success' && <TaskList tasks={tasks.state.data} onUpdated={replaceTask} />}
    </>
  );
}

function TaskList({ tasks, onUpdated }: { tasks: Task[]; onUpdated: (task: Task) => void }) {
  if (tasks.length === 0) {
    return <EmptyState>No tasks for this client yet. Add the first one above.</EmptyState>;
  }
  return (
    <ul className="list">
      {tasks.map((task) => (
        <TaskRow key={task.id} task={task} tasks={tasks} onUpdated={onUpdated} />
      ))}
    </ul>
  );
}
