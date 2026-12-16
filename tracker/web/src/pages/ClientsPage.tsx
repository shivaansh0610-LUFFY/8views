import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { listClients } from '../api/clients';
import { NewClientForm } from '../components/NewClientForm';
import { EmptyState, ErrorState, LoadingState } from '../components/states';
import { ClientStatusBadge } from '../components/StatusBadge';
import { useAsync, type AsyncState } from '../hooks/useAsync';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import type { Client } from '../types';

const SEARCH_DELAY_MS = 300;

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

  const clients = useAsync((signal) => listClients(search, signal), [search]);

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

      <ClientList state={clients.state} search={search} onRetry={clients.retry} />
    </section>
  );
}

function ClientList({
  state,
  search,
  onRetry,
}: {
  state: AsyncState<Client[]>;
  search: string;
  onRetry: () => void;
}) {
  if (state.status === 'loading') return <LoadingState label="Loading clients…" />;
  if (state.status === 'error') return <ErrorState message={state.error.message} onRetry={onRetry} />;

  if (state.data.length === 0) {
    return (
      <EmptyState>
        {search ? `No clients match “${search}”.` : 'No clients yet. Add your first one above.'}
      </EmptyState>
    );
  }

  return (
    <ul className="list">
      {state.data.map((client) => (
        <li key={client.id}>
          <Link to={`/clients/${client.id}`} className="list-row">
            <span className="list-title">{client.name}</span>
            <ClientStatusBadge status={client.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
