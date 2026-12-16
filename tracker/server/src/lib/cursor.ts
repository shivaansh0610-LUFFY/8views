import { ValidationError } from './errors.js';

const MAX_POSTGRES_INTEGER = 2_147_483_647;

/**
 * A position in the client list: the sort key and id of the last client on the previous page.
 * The next page is "everything after this position", which an index finds directly,
 * however deep into the list it is (unlike OFFSET, which reads and discards every skipped row).
 */
export type ClientCursor = { sortKey: string; id: number };

/** Opaque to the caller: base64url text they pass back unchanged. */
export function encodeCursor(cursor: ClientCursor): string {
  return Buffer.from(JSON.stringify([cursor.sortKey, cursor.id])).toString('base64url');
}

/** Reads a cursor sent by the caller. Anything we did not produce is a 400, never a 500. */
export function decodeCursor(raw: string): ClientCursor {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw invalidCursor();
  }

  if (!Array.isArray(value) || value.length !== 2) throw invalidCursor();
  const [sortKey, id] = value as [unknown, unknown];
  const validSortKey = typeof sortKey === 'string' && !sortKey.includes('\u0000');
  const validId = Number.isInteger(id) && (id as number) > 0 && (id as number) <= MAX_POSTGRES_INTEGER;
  if (!validSortKey || !validId) throw invalidCursor();

  return { sortKey, id: id as number };
}

function invalidCursor(): ValidationError {
  return new ValidationError('The cursor is invalid. Load the list again from the first page.', [
    { field: 'cursor', message: 'Invalid cursor' },
  ]);
}
