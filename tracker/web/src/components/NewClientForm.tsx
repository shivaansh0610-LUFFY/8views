import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { createClient } from '../api/clients';
import type { Client, ClientStatus } from '../types';
import { FormError } from './states';

export function NewClientForm({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState('');
  const [status, setStatus] = useState<ClientStatus>('active');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The list is paged and sorted A to Z, so a new client may land on a page not loaded yet.
  // Confirm it with a direct link instead of leaving the user to hunt for it.
  const [created, setCreated] = useState<Client | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return; // a double click must not create the client twice

    setSaving(true);
    setError(null);
    setCreated(null);
    try {
      setCreated(await createClient({ name, status }));
      setName('');
      setStatus('active');
      onCreated();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="card form-row" onSubmit={handleSubmit} aria-label="Add a client">
      <input
        className="input grow"
        placeholder="New client name"
        aria-label="New client name"
        value={name}
        maxLength={200}
        onChange={(event) => {
          setName(event.target.value);
          setCreated(null);
        }}
      />
      <select
        className="input"
        aria-label="Status"
        value={status}
        onChange={(event) => setStatus(event.target.value as ClientStatus)}
      >
        <option value="active">Active</option>
        <option value="paused">Paused</option>
      </select>
      <button type="submit" className="button" disabled={saving}>
        {saving ? 'Adding…' : 'Add client'}
      </button>
      <FormError message={error} />
      {created && (
        <p className="form-success" role="status">
          Added “{created.name}”. <Link to={`/clients/${created.id}`}>Open it</Link>
        </p>
      )}
    </form>
  );
}
