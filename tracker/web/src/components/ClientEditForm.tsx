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

    // Send only the fields the user changed. Sending both would also write back the other
    // field as this form first saw it, undoing a change made meanwhile in another tab.
    const changes: { name?: string; status?: ClientStatus } = {};
    if (name.trim() !== client.name) changes.name = name;
    if (status !== client.status) changes.status = status;
    if (Object.keys(changes).length === 0) {
      onCancel();
      return;
    }

    setSaving(true);
    setError(null);
    try {
      onSaved(await updateClient(client.id, changes));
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
