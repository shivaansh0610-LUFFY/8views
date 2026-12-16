import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { EmptyState } from './components/states';
import { ClientPage } from './pages/ClientPage';
import { ClientsPage } from './pages/ClientsPage';

export function App() {
  return (
    <BrowserRouter>
      <div className="page">
        <header className="page-header">
          <Link to="/" className="brand">
            Client Tracker
          </Link>
        </header>
        <main>
          <Routes>
            <Route path="/" element={<ClientsPage />} />
            <Route path="/clients/:clientId" element={<ClientPage />} />
            <Route path="*" element={<EmptyState>This page does not exist.</EmptyState>} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
