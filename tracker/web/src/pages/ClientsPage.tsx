import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { listClients } from '../api/clients';
import { NewClientForm } from '../components/NewClientForm';
import { EmptyState, ErrorState, FormError, LoadingState } from '../components/states';
import { ClientStatusBadge } from '../components/StatusBadge';
import { useAsync, type AsyncState } from '../hooks/useAsync';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { appendPage, type LoadedList } from '../lib/pagination';
import type { Client, ClientPage } from '../types';

const SEARCH_DELAY_MS = 300;

type ClientList = LoadedList<Client>;

export function ClientsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchInput, setSearchInput] = useState(() => searchParams.get('q') ?? '');

  // Search only once the user pauses typing, not on every key press.
  const search = useDebouncedValue(searchInput.trim(), SEARCH_DELAY_MS);

  // Copy the search into the URL (?q=acme) so a refresh or the back button keeps it.
  // The check stops a loop: writing the URL re-renders, which would run this again.
  useEffect(() => {
    if ((searchParams.get('q') ?? '') === search) return;
    setSearchParams(search ? { q: search } : {}, { replace: true });
  }, [search, searchParams, setSearchParams]);

  // The first page. Later pages are added by "Load more".
  const clients = useAsync(
    async (signal): Promise<ClientList> => ({ search, ...(await listClients({ search }, signal)) }),
    [search],
  );

  return (
    <section>
      <div className="section-header">
        <h2>Clients</h2>
        <input
          type="search"
          className="input search"
          placeholder="Search by name"
          aria-label="Search clients by name"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
        />
      </div>

      <NewClientForm onCreated={clients.refresh} />

      <ClientListView
        // A new search starts a fresh list, with fresh "Load more" state.
        key={search}
        state={clients.state}
        search={search}
        onRetry={clients.retry}
        onPageLoaded={(page, requestedFor) =>
          clients.setData((current) => appendPage(current, page, requestedFor))
        }
      />
    </section>
  );
}

function ClientListView({
  state,
  search,
  onRetry,
  onPageLoaded,
}: {
  state: AsyncState<ClientList>;
  search: string;
  onRetry: () => void;
  onPageLoaded: (page: ClientPage, requestedFor: { search: string; cursor: string }) => void;
}) {
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  if (state.status === 'loading') return <LoadingState label="Loading clients…" />;
  if (state.status === 'error') return <ErrorState message={state.error.message} onRetry={onRetry} />;

  const { items, nextCursor } = state.data;

  if (items.length === 0) {
    return (
      <EmptyState>
        {search ? `No clients match “${search}”.` : 'No clients yet. Add your first one above.'}
      </EmptyState>
    );
  }

  async function loadMore(cursor: string) {
    const requestedFor = { search, cursor };
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      onPageLoaded(await listClients(requestedFor), requestedFor);
    } catch (err) {
      setLoadMoreError((err as Error).message);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <>
      <ul className="list">
        {items.map((client) => (
          <li key={client.id}>
            <Link to={`/clients/${client.id}`} className="list-row">
              <span className="list-title">{client.name}</span>
              <ClientStatusBadge status={client.status} />
            </Link>
          </li>
        ))}
      </ul>

      <div className="list-footer">
        <span className="muted small">
          Showing {items.length.toLocaleString()} {items.length === 1 ? 'client' : 'clients'}
          {nextCursor ? '' : ' (all of them)'}
        </span>
        {nextCursor && (
          <button
            type="button"
            className="button button-secondary"
            onClick={() => loadMore(nextCursor)}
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
