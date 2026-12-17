import { useState } from 'react';
import { Link } from 'react-router';
import { getOverdue } from '../api/overdue';
import { EmptyState, ErrorState, FormError, LoadingState } from '../components/states';
import { ClientStatusBadge, TaskStatusBadge } from '../components/StatusBadge';
import { useAsync, type AsyncState } from '../hooks/useAsync';
import { formatDueDate, isOverdue, todayAsCalendarDate } from '../lib/dates';
import { countOf, daysLate } from '../lib/overdue';
import { appendPage } from '../lib/pagination';
import type { OverdueClient, OverduePage as OverduePageData, OverdueTask } from '../types';

/**
 * Which clients have late work, worst first, and what each late task is stuck behind.
 * "Late" is measured against the browser's own date, the same as on a client's page.
 */
export function OverduePage() {
  const overdue = useAsync((signal) => getOverdue({ today: todayAsCalendarDate() }, signal), []);

  return (
    <section>
      <div className="section-header">
        <h2>Overdue</h2>
      </div>
      <OverdueView
        state={overdue.state}
        onRetry={overdue.retry}
        onPageLoaded={(page, requestedFrom) =>
          overdue.setData((current) => appendPage(current, page, requestedFrom))
        }
      />
    </section>
  );
}

function OverdueView({
  state,
  onRetry,
  onPageLoaded,
}: {
  state: AsyncState<OverduePageData>;
  onRetry: () => void;
  onPageLoaded: (page: OverduePageData, requestedFrom: OverduePageData) => void;
}) {
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  if (state.status === 'loading') return <LoadingState label="Loading overdue tasks…" />;
  if (state.status === 'error') return <ErrorState message={state.error.message} onRetry={onRetry} />;

  const { today, totals, items, nextCursor } = state.data;

  if (items.length === 0) {
    return (
      <EmptyState>
        Nothing is overdue. Every task due before {formatDueDate(today)} is done.
      </EmptyState>
    );
  }

  async function loadMore(requestedFrom: OverduePageData, cursor: string) {
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      // The same day as the first page, even if midnight has passed since.
      onPageLoaded(await getOverdue({ today: requestedFrom.today, cursor }), requestedFrom);
    } catch (err) {
      setLoadMoreError((err as Error).message);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <>
      <p className="overdue-summary">
        <strong>{countOf(totals.tasks, 'overdue task')}</strong> across{' '}
        <strong>{countOf(totals.clients, 'client')}</strong>, as of {formatDueDate(today)}. The client
        kept waiting longest comes first.
      </p>

      <ul className="overdue-list">
        {items.map((client) => (
          <OverdueClientCard key={client.id} client={client} today={today} />
        ))}
      </ul>

      <div className="list-footer">
        <span className="muted small">
          Showing {items.length.toLocaleString()} of {countOf(totals.clients, 'client')}
        </span>
        {nextCursor && (
          <button
            type="button"
            className="button button-secondary"
            onClick={() => loadMore(state.data, nextCursor)}
            disabled={loadingMore}
          >
            {loadingMore ? 'Loading…' : 'Load more'}
          </button>
        )}
      </div>
      <FormError message={loadMoreError} />
    </>
  );
}

function OverdueClientCard({ client, today }: { client: OverdueClient; today: string }) {
  const clientUrl = `/clients/${client.id}`;
  const notShown = client.overdueCount - client.tasks.length;

  return (
    <li className="overdue-client">
      <div className="overdue-client-header">
        <div className="title-with-badge">
          {/* The client page's back link uses this to come back here. */}
          <Link to={clientUrl} state={{ from: 'overdue' }} className="overdue-client-name">
            {client.name}
          </Link>
          {client.status === 'paused' && <ClientStatusBadge status={client.status} />}
        </div>
        <span className="muted small">
          {countOf(client.overdueCount, 'overdue task')} · oldest {daysLate(client.tasks[0]?.daysOverdue ?? 0)}
        </span>
      </div>

      <ul className="overdue-tasks">
        {client.tasks.map((task) => (
          <OverdueTaskRow key={task.id} task={task} today={today} />
        ))}
      </ul>

      {notShown > 0 && (
        <Link to={clientUrl} state={{ from: 'overdue' }} className="overdue-more small">
          and {countOf(notShown, 'more overdue task')}
        </Link>
      )}
    </li>
  );
}

function OverdueTaskRow({ task, today }: { task: OverdueTask; today: string }) {
  return (
    <li className="overdue-task">
      <div className="grow">
        <div className="list-title">{task.title}</div>
        <div className="muted small">
          Due {formatDueDate(task.dueDate)} · <span className="text-overdue">{daysLate(task.daysOverdue)}</span>
        </div>
        {task.waitingFor.length > 0 && (
          <div className="needs">
            <span className="tag-waiting needs-label">Waiting for</span>
            {task.waitingFor.map((needed) => (
              <span key={needed.id} className="chip chip-static">
                {needed.title}
                {isOverdue(needed.dueDate, false, today) && <span className="chip-note"> (also overdue)</span>}
              </span>
            ))}
            {task.waitingForCount > task.waitingFor.length && (
              <span className="muted small">and {task.waitingForCount - task.waitingFor.length} more</span>
            )}
          </div>
        )}
      </div>
      <TaskStatusBadge status={task.status} />
    </li>
  );
}
