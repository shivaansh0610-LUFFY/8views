import { useState } from 'react';
import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from './components/states';
import { useSession } from './hooks/useSession';
import { AuthPage } from './pages/AuthPage';
import { ClientPage } from './pages/ClientPage';
import { ClientsPage } from './pages/ClientsPage';
import { OverduePage } from './pages/OverduePage';
import type { Account } from './types';

export function App() {
  const session = useSession();
  const { state } = session;

  return (
    <BrowserRouter>
      <div className="page">
        <header className="page-header">
          <Link to="/" className="brand">
            Client Tracker
          </Link>
          {state.status === 'signedIn' && (
            <>
              <nav className="nav" aria-label="Main">
                {/* `end`: "Clients" is not highlighted on every page below "/". */}
                <NavLink to="/" end className="nav-link">
                  Clients
                </NavLink>
                <NavLink to="/overdue" className="nav-link">
                  Overdue
                </NavLink>
              </nav>
              <AccountBar account={state.account} onLogOut={session.logOut} />
            </>
          )}
        </header>
        <main>
          {state.status === 'checking' && <LoadingState label="Loading…" />}
          {state.status === 'error' && (
            <ErrorState message={state.error.message} onRetry={session.retry} />
          )}
          {/* Any page asked for while logged out shows the login form; after logging in,
              the same URL shows the page that was asked for. */}
          {state.status === 'signedOut' && (
            <AuthPage notice={state.notice} onSignedIn={session.signedIn} />
          )}
          {state.status === 'signedIn' && (
            // A different user gets fresh pages: nothing loaded for the previous one is kept.
            <Routes key={state.account.user.id}>
              <Route path="/" element={<ClientsPage />} />
              <Route path="/clients/:clientId" element={<ClientPage />} />
              <Route path="/overdue" element={<OverduePage />} />
              <Route path="*" element={<EmptyState>This page does not exist.</EmptyState>} />
            </Routes>
          )}
        </main>
      </div>
    </BrowserRouter>
  );
}

function AccountBar({ account, onLogOut }: { account: Account; onLogOut: () => Promise<void> }) {
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogOut() {
    setLoggingOut(true);
    setError(null);
    try {
      await onLogOut();
    } catch (err) {
      setError((err as Error).message);
      setLoggingOut(false);
    }
  }

  return (
    <div className="account-bar">
      <span className="account-name">{account.agency.name}</span>
      <span className="muted small">{account.user.email}</span>
      <button type="button" className="button button-secondary" onClick={handleLogOut} disabled={loggingOut}>
        {loggingOut ? 'Logging out…' : 'Log out'}
      </button>
      {error && (
        <span className="form-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
