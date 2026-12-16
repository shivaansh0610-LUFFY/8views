import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';

export type AsyncState<T> =
  | { status: 'loading' }
  | { status: 'error'; error: Error }
  | { status: 'success'; data: T };

/**
 * Loads data when the component mounts and whenever `deps` change.
 *
 * - Cancels the previous request when deps change, so a slow old answer (say, for the
 *   search "ac") can never overwrite a newer one (for "acme").
 * - retry(): load again and show the loading state (after an error).
 * - refresh(): load again but keep showing the current data meanwhile (after a change).
 * - setData(): update the loaded data locally, e.g. with the task the server just returned.
 */
export function useAsync<T>(load: (signal: AbortSignal) => Promise<T>, deps: DependencyList) {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading' });
  const [loadCount, setLoadCount] = useState(0);
  const keepDataWhileLoading = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    if (!keepDataWhileLoading.current) setState({ status: 'loading' });
    keepDataWhileLoading.current = false;

    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ status: 'success', data });
      },
      (error: Error) => {
        if (!controller.signal.aborted) setState({ status: 'error', error });
      },
    );
    return () => controller.abort();
    // `load` is a new function on every render, so it is not a dependency;
    // the caller's deps say when to load again.
  }, [...deps, loadCount]);

  const retry = useCallback(() => setLoadCount((count) => count + 1), []);

  const refresh = useCallback(() => {
    keepDataWhileLoading.current = true;
    setLoadCount((count) => count + 1);
  }, []);

  const setData = useCallback((update: (current: T) => T) => {
    setState((current) =>
      current.status === 'success' ? { status: 'success', data: update(current.data) } : current,
    );
  }, []);

  return { state, retry, refresh, setData };
}
