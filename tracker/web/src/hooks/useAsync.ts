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
 *   A load that was already running when this happened is not used: it may have read the
 *   data before the change, and would undo it on screen. It is loaded again instead.
 */
export function useAsync<T>(load: (signal: AbortSignal) => Promise<T>, deps: DependencyList) {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading' });
  const [loadCount, setLoadCount] = useState(0);
  const keepDataWhileLoading = useRef(false);
  // Counts setData calls, so a load can tell whether one happened while it was running.
  const localChanges = useRef(0);

  const retry = useCallback(() => setLoadCount((count) => count + 1), []);

  const refresh = useCallback(() => {
    keepDataWhileLoading.current = true;
    setLoadCount((count) => count + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    if (!keepDataWhileLoading.current) setState({ status: 'loading' });
    keepDataWhileLoading.current = false;
    const localChangesAtStart = localChanges.current;

    load(controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        if (localChanges.current !== localChangesAtStart) refresh();
        else setState({ status: 'success', data });
      },
      (error: Error) => {
        if (!controller.signal.aborted) setState({ status: 'error', error });
      },
    );
    return () => controller.abort();
    // `load` is a new function on every render, so it is not a dependency;
    // the caller's deps say when to load again.
  }, [...deps, loadCount]);

  const setData = useCallback((update: (current: T) => T) => {
    localChanges.current += 1;
    setState((current) =>
      current.status === 'success' ? { status: 'success', data: update(current.data) } : current,
    );
  }, []);

  return { state, retry, refresh, setData };
}
