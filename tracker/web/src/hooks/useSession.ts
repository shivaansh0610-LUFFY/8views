import { useCallback, useEffect, useState } from 'react';
import { getAccount, logOut as apiLogOut } from '../api/auth';
import { ApiError, setSessionEndedHandler } from '../api/http';
import type { Account } from '../types';

export type SessionState =
  | { status: 'checking' }
  | { status: 'error'; error: Error }
  | { status: 'signedOut'; notice?: string }
  | { status: 'signedIn'; account: Account };

// Any change to this localStorage key tells the app's other open tabs that the login changed.
const LOGIN_CHANGED_KEY = 'tracker:login-changed';

/**
 * Who is logged in. Asks the API once at start (the session cookie is invisible to scripts),
 * then follows logins and logouts in this tab, in other tabs, and sessions that expire.
 */
export function useSession() {
  const [state, setState] = useState<SessionState>({ status: 'checking' });
  const [checks, setChecks] = useState(0);
  const checkAgain = useCallback(() => setChecks((count) => count + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    getAccount(controller.signal).then(
      (account) => {
        if (!controller.signal.aborted) setState({ status: 'signedIn', account });
      },
      (error: Error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) setState({ status: 'signedOut' });
        else setState({ status: 'error', error });
      },
    );
    return () => controller.abort();
  }, [checks]);

  // While logged in, a 401 from any request means the session is over (it expired, or the
  // user logged out in another tab): show the login page instead of a broken one.
  useEffect(() => {
    if (state.status !== 'signedIn') return;
    setSessionEndedHandler(() =>
      setState({ status: 'signedOut', notice: 'Your session has ended. Please log in again.' }),
    );
    return () => setSessionEndedHandler(null);
  }, [state.status]);

  // All tabs share one cookie. After a login or logout in another tab this tab would
  // otherwise keep showing the old account's name over the new account's data.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === LOGIN_CHANGED_KEY) checkAgain();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [checkAgain]);

  const signedIn = useCallback((account: Account) => {
    setState({ status: 'signedIn', account });
    tellOtherTabs();
  }, []);

  const logOut = useCallback(async () => {
    await apiLogOut();
    setState({ status: 'signedOut' });
    tellOtherTabs();
  }, []);

  const retry = useCallback(() => {
    setState({ status: 'checking' });
    checkAgain();
  }, [checkAgain]);

  return { state, signedIn, logOut, retry };
}

function tellOtherTabs(): void {
  // Another tab gets a "storage" event only when the value changes, so write a new one each time.
  localStorage.setItem(LOGIN_CHANGED_KEY, String(Date.now()));
}
