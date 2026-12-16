/** An API failure, with a message that is safe to show to the user. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type ErrorBody = { error?: { code?: string; message?: string; details?: unknown } };

let onSessionEnded: (() => void) | null = null;

/**
 * Called when the API says nobody is logged in (UNAUTHENTICATED): the session expired, or the
 * user logged out in another tab. The app registers this while someone is logged in.
 */
export function setSessionEndedHandler(handler: (() => void) | null): void {
  onSessionEnded = handler;
}

/**
 * Calls the API and returns the parsed JSON body.
 * Throws ApiError for every kind of failure: server offline, non-JSON reply, or an error status.
 */
export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init.headers },
    });
  } catch (err) {
    // A request we cancelled on purpose (the page moved on) is not a network failure.
    if (init.signal?.aborted) throw err;
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server. Check your connection and try again.');
  }

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const error = (body as ErrorBody | null)?.error;
    if (response.status === 401 && error?.code === 'UNAUTHENTICATED') onSessionEnded?.();
    throw new ApiError(
      response.status,
      error?.code ?? 'UNKNOWN_ERROR',
      error?.message ?? `The server returned an error (${response.status}). Please try again.`,
      error?.details,
    );
  }
  return body as T;
}
