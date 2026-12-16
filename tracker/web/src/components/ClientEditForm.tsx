import { useState, type FormEvent } from 'react';
import { updateClient } from '../api/clients';
import type { Client, ClientStatus } from '../types';
import { FormError } from './states';

export function ClientEditForm({
  client,
  onSaved,
  onCancel,
}: {
  client: Client;
  onSaved: (client: Client) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(client.name);
  const [status, setStatus] = useState<ClientStatus>(client.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    setError(null);
    try {
      onSaved(await updateClient(client.id, { name, status }));
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <form className="card form-row" onSubmit={handleSubmit} aria-label="Edit client">
      <input
        className="input grow"
        aria-label="Client name"
        value={name}
        maxLength={200}
        onChange={(event) => setName(event.target.value)}
        autoFocus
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
        {saving ? 'Saving…' : 'Save'}
      </button>
      <button type="button" className="button button-secondary" onClick={onCancel} disabled={saving}>
        Cancel
      </button>
      <FormError message={error} />
    </form>
  );
}
