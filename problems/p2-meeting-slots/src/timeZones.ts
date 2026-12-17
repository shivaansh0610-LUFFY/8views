/**
 * Turning local clock times into real moments and back, with the time zone database built
 * into JavaScript (`Intl`). No library: the one thing needed is a zone's offset at a given
 * moment, and `Intl.DateTimeFormat` knows it, daylight saving time included.
 *
 * A moment is a number of milliseconds since 1970-01-01 00:00 UTC, as `Date.getTime()`
 * gives. A local day is a number of days since 1970-01-01, counted on the local calendar.
 */

export const MINUTE_MS = 60_000;
export const DAY_MS = 24 * 60 * MINUTE_MS;

const formatters = new Map<string, Intl.DateTimeFormat>();

/** One formatter per time zone, kept: making one takes far longer than using it. */
function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone, // throws a RangeError for a zone it does not know
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Refuses anything that is not a time zone this runtime knows, naming it as `name`. */
export function assertTimeZone(timeZone: string, name: string): void {
  try {
    if (typeof timeZone !== 'string') throw new TypeError();
    formatterFor(timeZone);
  } catch {
    throw new RangeError(
      `${name} must be a time zone name such as 'Europe/London', got ${JSON.stringify(timeZone)}`,
    );
  }
}

/**
 * What the clock in `timeZone` reads at `moment`, written as if it were a UTC moment.
 * `wallClock(zone, moment) - moment` is the zone's offset from UTC at that moment.
 */
export function wallClock(timeZone: string, moment: number): number {
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const part of formatterFor(timeZone).formatToParts(moment)) {
    const value = Number(part.value);
    if (part.type === 'year') year = value;
    else if (part.type === 'month') month = value;
    else if (part.type === 'day') day = value;
    else if (part.type === 'hour') hour = value;
    else if (part.type === 'minute') minute = value;
    else if (part.type === 'second') second = value;
  }
  const milliseconds = ((moment % 1000) + 1000) % 1000; // formatToParts stops at seconds
  return Date.UTC(year, month - 1, day, hour, minute, second) + milliseconds;
}

/** The local day (days since 1970-01-01 on the local calendar) in `timeZone` at `moment`. */
export function localDayAt(timeZone: string, moment: number): number {
  return Math.floor(wallClock(timeZone, moment) / DAY_MS);
}

/** 0 for Sunday to 6 for Saturday. */
export function weekdayOf(localDay: number): number {
  return new Date(localDay * DAY_MS).getUTCDay();
}

/**
 * The moment when the clock in `timeZone` reads `minutes` after midnight on `localDay`.
 * `minutes` may be 1440, meaning midnight at the end of that day.
 *
 * On the days clocks change, it follows the calendar standard (RFC 5545, section 3.3.5):
 * - a time that happens twice (01:30 when clocks go back) means the first of the two;
 * - a time that never happens (02:30 when clocks go forward in New York) is read with the
 *   offset from before the jump, so 02:30 becomes 03:30.
 *
 * It assumes a zone changes its offset at most once within a day either side of the time,
 * which holds for every zone today.
 */
export function momentOf(timeZone: string, localDay: number, minutes: number): number {
  const wanted = localDay * DAY_MS + minutes * MINUTE_MS; // the clock reading, as if UTC
  // The offsets a day before and a day after. The moment wanted is within 14 hours of
  // `wanted`, so if the clocks change near it, these are the offsets either side.
  const offsetBefore = wallClock(timeZone, wanted - DAY_MS) - (wanted - DAY_MS);
  const offsetAfter = wallClock(timeZone, wanted + DAY_MS) - (wanted + DAY_MS);
  const early = wanted - offsetBefore;
  const late = wanted - offsetAfter;
  const earlyFits = wallClock(timeZone, early) === wanted;
  const lateFits = wallClock(timeZone, late) === wanted;
  if (earlyFits && lateFits) return Math.min(early, late); // happens twice: the first
  if (earlyFits) return early;
  if (lateFits) return late;
  return early; // never happens: read with the offset from before the jump
}

/** `'2026-03-08'` as days since 1970-01-01. Refuses anything that is not a real date. */
export function parseLocalDay(date: string, name: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof date === 'string' ? date : '');
  const time = match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : NaN;
  if (!match || new Date(time).toISOString().slice(0, 10) !== date) {
    throw new RangeError(`${name} must be a date written YYYY-MM-DD, got ${JSON.stringify(date)}`);
  }
  return time / DAY_MS;
}

/** The moment when the clock in `timeZone` reads `minutes` after midnight on `date`. */
export function atLocalTime(timeZone: string, date: string, minutes: number): Date {
  assertTimeZone(timeZone, 'timeZone');
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 24 * 60) {
    throw new RangeError(`minutes must be a whole number from 0 to 1440, got ${minutes}`);
  }
  return new Date(momentOf(timeZone, parseLocalDay(date, 'date'), minutes));
}

/**
 * One local day in `timeZone`, from midnight to midnight, as real moments: the range to
 * search for "a meeting on this day, in my time zone". Usually 24 hours long, but 23 or 25
 * on the days clocks change.
 */
export function localDay(timeZone: string, date: string): { start: Date; end: Date } {
  assertTimeZone(timeZone, 'timeZone');
  const day = parseLocalDay(date, 'date');
  return {
    start: new Date(momentOf(timeZone, day, 0)),
    end: new Date(momentOf(timeZone, day + 1, 0)),
  };
}
