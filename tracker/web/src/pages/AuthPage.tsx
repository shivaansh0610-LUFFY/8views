import { useState, type FormEvent } from 'react';
import { logIn, register } from '../api/auth';
import { FormError } from '../components/states';
import type { Account } from '../types';

type Mode = 'logIn' | 'register';

/** Log in, or create a new agency with its first user. */
export function AuthPage({
  notice,
  onSignedIn,
}: {
  notice?: string;
  onSignedIn: (account: Account) => void;
}) {
  const [mode, setMode] = useState<Mode>('logIn');
  const [agencyName, setAgencyName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    setError(null);
    try {
      const account =
        mode === 'logIn'
          ? await logIn({ email, password })
          : await register({ agencyName, email, password });
      onSignedIn(account);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  function switchTo(nextMode: Mode) {
    setMode(nextMode);
    setError(null);
  }

  const isLogIn = mode === 'logIn';

  return (
    <section className="auth">
      {/* noValidate: the server checks the input and says what is wrong, in one place. */}
      <form className="card auth-form" onSubmit={handleSubmit} noValidate aria-label={isLogIn ? 'Log in' : 'Create an agency'}>
        <h2>{isLogIn ? 'Log in' : 'Create an agency'}</h2>
        {notice && isLogIn && <p className="notice">{notice}</p>}

        {!isLogIn && (
          <label className="field">
            Agency name
            <input
              className="input"
              value={agencyName}
              maxLength={200}
              autoComplete="organization"
              onChange={(event) => setAgencyName(event.target.value)}
            />
          </label>
        )}
        <label className="field">
          Email
          <input
            className="input"
            type="email"
            value={email}
            autoComplete="email"
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="field">
          Password
          <input
            className="input"
            type="password"
            value={password}
            autoComplete={isLogIn ? 'current-password' : 'new-password'}
            onChange={(event) => setPassword(event.target.value)}
          />
          {!isLogIn && <span className="muted small">At least 8 characters.</span>}
        </label>

        <button type="submit" className="button" disabled={saving}>
          {isLogIn ? (saving ? 'Logging in…' : 'Log in') : saving ? 'Creating…' : 'Create agency'}
        </button>
        <FormError message={error} />

        <p className="muted small">
          {isLogIn ? 'New here? ' : 'Already have an account? '}
          <button type="button" className="link-button" onClick={() => switchTo(isLogIn ? 'register' : 'logIn')}>
            {isLogIn ? 'Create an agency' : 'Log in'}
          </button>
        </p>
      </form>
    </section>
  );
}
