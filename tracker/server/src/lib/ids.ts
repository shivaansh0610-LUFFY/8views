import { NotFoundError } from './errors.js';

const MAX_POSTGRES_INTEGER = 2_147_483_647;

/**
 * Turns an id from the URL into a number.
 * Anything that cannot be a real id ("abc", "-1", "1.5", "99999999999") is reported as
 * "not found", the same answer as an id that does not exist. Passing it to Postgres
 * instead would fail the integer cast and surface as a 500.
 */
export function parseId(raw: string | undefined, what: string): number {
  if (raw === undefined || !/^[1-9]\d{0,9}$/.test(raw)) throw new NotFoundError(what);

  const id = Number(raw);
  if (id > MAX_POSTGRES_INTEGER) throw new NotFoundError(what);
  return id;
}
