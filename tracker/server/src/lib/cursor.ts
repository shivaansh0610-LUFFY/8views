import { isRealCalendarDate } from './dates.js';
import { ValidationError } from './errors.js';

const MAX_POSTGRES_INTEGER = 2_147_483_647;

/*
 * A cursor is a position in a sorted list: the sort values of the last row of the previous
 * page. The next page is "everything after this position", which an index or a row
 * comparison finds directly, however deep into the list it is (unlike OFFSET, which reads
 * and discards every skipped row).
 *
 * To the caller it is opaque base64url text that they pass back unchanged. Anything we did
 * not produce is a 400, never a 500.
 */

/** A position in the client list (A to Z): the last client's lower-cased name and id. */
export type ClientCursor = { sortKey: string; id: number };

export function encodeCursor(cursor: ClientCursor): string {
  return encodeParts([cursor.sortKey, cursor.id]);
}

export function decodeCursor(raw: string): ClientCursor {
  const [sortKey, id] = decodeParts(raw, 2);
  if (!isSortKey(sortKey) || !isRowId(id)) throw invalidCursor();
  return { sortKey, id };
}

/**
 * A position in the overdue list, which is sorted by the client's oldest overdue due date,
 * then by how many overdue tasks it has (most first), then like the client list.
 */
export type OverdueCursor = {
  oldestDueDate: string;
  overdueCount: number;
  sortKey: string;
  id: number;
};

export function encodeOverdueCursor(cursor: OverdueCursor): string {
  return encodeParts([cursor.oldestDueDate, cursor.overdueCount, cursor.sortKey, cursor.id]);
}

export function decodeOverdueCursor(raw: string): OverdueCursor {
  const [oldestDueDate, overdueCount, sortKey, id] = decodeParts(raw, 4);
  const validDate = typeof oldestDueDate === 'string' && isRealCalendarDate(oldestDueDate);
  if (!validDate || !isRowId(overdueCount) || !isSortKey(sortKey) || !isRowId(id)) {
    throw invalidCursor();
  }
  return { oldestDueDate, overdueCount, sortKey, id };
}

function encodeParts(parts: unknown[]): string {
  return Buffer.from(JSON.stringify(parts)).toString('base64url');
}

/** The cursor's values, if it is a JSON array of exactly `count` of them. */
function decodeParts(raw: string, count: number): unknown[] {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw invalidCursor();
  }
  if (!Array.isArray(value) || value.length !== count) throw invalidCursor();
  return value;
}

/** Text Postgres can compare: it cannot hold the NUL character. */
function isSortKey(value: unknown): value is string {
  return typeof value === 'string' && !value.includes('\u0000');
}

/** A whole number that fits a Postgres integer column and is at least 1. */
function isRowId(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0 && (value as number) <= MAX_POSTGRES_INTEGER;
}

function invalidCursor(): ValidationError {
  return new ValidationError('The cursor is invalid. Load the list again from the first page.', [
    { field: 'cursor', message: 'Invalid cursor' },
  ]);
}
