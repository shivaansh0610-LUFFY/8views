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
  // The search the list shows is the one in the URL (?q=acme), so a refresh, the back and
  // forward buttons and links all keep it.
  const search = searchParams.get('q') ?? '';
  const [searchInput, setSearchInput] = useState(search);
  // What the user typed, once they pause typing: not a search on every key press.
  const typedSearch = useDebouncedValue(searchInput.trim(), SEARCH_DELAY_MS);

  // Typing changes the URL...
  useEffect(() => {
    if (typedSearch === search) return;
    setSearchParams(typedSearch ? { q: typedSearch } : {}, { replace: true });
    // Runs only when the typed search settles, so it never undoes a URL change made elsewhere.
  }, [typedSearch]);

  // ...and a URL change made elsewhere (back, forward, the "Client Tracker" link) changes
  // the search box. When the URL changed because of typing, it already matches.
  useEffect(() => {
    if (search !== typedSearch) setSearchInput(search);
    // Runs only when the URL changes, so it never undoes typing.
  }, [search]);

  // The first page. Later pages are added by "Load more".
  const clients = useAsync((signal) => listClients({ search }, signal), [search]);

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
        onPageLoaded={(page, requestedFrom) =>
          clients.setData((current) => appendPage(current, page, requestedFrom))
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
  onPageLoaded: (page: ClientPage, requestedFrom: ClientList) => void;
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

  async function loadMore(requestedFrom: ClientList, cursor: string) {
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      onPageLoaded(await listClients({ search, cursor }), requestedFrom);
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
            {/* The client page's "All clients" link uses this to come back to the same search. */}
            <Link to={`/clients/${client.id}`} state={{ listSearch: search }} className="list-row">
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
