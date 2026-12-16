import { useEffect, useState } from 'react';
import { apiRequest } from './api/http';

type Health = { status: string; database: string };

type HealthState =
  | { kind: 'loading' }
  | { kind: 'ok'; health: Health }
  | { kind: 'error'; message: string };

export function App() {
  return (
    <div className="page">
      <header className="page-header">
        <h1>Client Tracker</h1>
        <ApiStatus />
      </header>
      <main>
        <p className="muted">Clients and tasks come next.</p>
      </main>
    </div>
  );
}

/** Small badge that proves the browser → API → database path works end to end. */
function ApiStatus() {
  const [state, setState] = useState<HealthState>({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;
    apiRequest<Health>('/health')
      .then((health) => !cancelled && setState({ kind: 'ok', health }))
      .catch((err: Error) => !cancelled && setState({ kind: 'error', message: err.message }));
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.kind === 'loading') return <span className="badge">Checking API…</span>;
  if (state.kind === 'error') {
    return (
      <span className="badge badge-error" title={state.message}>
        API unavailable
      </span>
    );
  }
  return <span className="badge badge-ok">API and database connected</span>;
}
