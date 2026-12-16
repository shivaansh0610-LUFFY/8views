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

const SESSION_ENDED = 'Your session has ended. Please log in again.';

/**
 * Who is logged in. Asks the API at start (the session cookie is invisible to scripts),
 * then follows logins and logouts in this tab, in other tabs, and sessions that expire.
 */
export function useSession() {
  const [state, setState] = useState<SessionState>({ status: 'checking' });
  // Each new value asks the API again; `notice` is shown if the answer is "nobody".
  const [check, setCheck] = useState<{ notice?: string }>({});

  /**
   * Asks the API who is logged in now. Until it answers, the pages are taken off the
   * screen: they may belong to an account that is no longer the one logged in, and their
   * next request would already carry the new account's cookie.
   */
  const checkAgain = useCallback((notice?: string) => {
    setState({ status: 'checking' });
    setCheck({ notice });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getAccount(controller.signal).then(
      (account) => {
        if (!controller.signal.aborted) setState({ status: 'signedIn', account });
      },
      (error: Error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) {
          setState({ status: 'signedOut', notice: check.notice });
        } else {
          setState({ status: 'error', error });
        }
      },
    );
    return () => controller.abort();
  }, [check]);

  // While logged in, a 401 from any request means the login changed: the session expired,
  // or the user logged out, perhaps in another tab and perhaps straight back in as someone
  // else. So ask the API who is logged in now, rather than assume it is nobody.
  useEffect(() => {
    if (state.status !== 'signedIn') return;
    setSessionEndedHandler(() => checkAgain(SESSION_ENDED));
    return () => setSessionEndedHandler(null);
  }, [state.status, checkAgain]);

  // All tabs share one cookie, so a login or logout in another tab changes this tab's too.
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

  const retry = useCallback(() => checkAgain(), [checkAgain]);

  return { state, signedIn, logOut, retry };
}

function tellOtherTabs(): void {
  // Other tabs get a "storage" event only when the value changes, so write a new one every
  // time: a timestamp alone could repeat if two tabs changed the login in one millisecond.
  localStorage.setItem(LOGIN_CHANGED_KEY, `${Date.now()}-${Math.random()}`);
}
