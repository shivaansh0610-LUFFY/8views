/**
 * A block of time in whole minutes since midnight, from `start` up to but not including
 * `end`. A meeting from 09:00 to 10:00 is `{ start: 540, end: 600 }`: the person is busy
 * at 09:59 and free again at 10:00, so a meeting can start the minute another one ends.
 */
export interface Interval {
  start: number;
  end: number;
}

export const MINUTES_IN_DAY = 24 * 60;

/** The working day from the task, 09:00–18:00. Frozen, so no caller can change everyone's default. */
export const WORKING_DAY: Readonly<Interval> = Object.freeze({ start: 9 * 60, end: 18 * 60 });

function isMinuteOfDay(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MINUTES_IN_DAY;
}

function isValidInterval(block: Interval): boolean {
  return isMinuteOfDay(block?.start) && isMinuteOfDay(block?.end) && block.start <= block.end;
}

/**
 * Checks one block of time: whole minutes from 0 to 1440 (midnight to midnight), and an end
 * that is not before the start. `name` says which block it is in the error, e.g. `busy[3]`.
 */
export function assertValidInterval(block: Interval, name: string): void {
  const start: unknown = block?.start;
  const end: unknown = block?.end;
  if (!isMinuteOfDay(start) || !isMinuteOfDay(end)) {
    throw new RangeError(
      `${name} must have a start and an end in whole minutes from 0 to 1440, got start ${String(start)}, end ${String(end)}`,
    );
  }
  if (end < start) {
    throw new RangeError(`${name} ends before it starts: start ${start}, end ${end}`);
  }
}

/** Checks a list of busy blocks. `name` is the list's name in errors, e.g. `people[2].busy`. */
export function assertValidBusyTimes(busy: readonly Interval[], name: string): void {
  if (!Array.isArray(busy)) {
    throw new TypeError(`${name} must be an array of busy blocks, got ${String(busy)}`);
  }
  for (let i = 0; i < busy.length; i++) {
    // The name is only built for a wrong block: building it for each of thousands of
    // blocks made the check slower than the search itself.
    if (!isValidInterval(busy[i]!)) assertValidInterval(busy[i]!, `${name}[${i}]`);
  }
}

/** A meeting length must be a whole number of minutes, at least 1. */
export function assertValidLength(minutes: number): void {
  if (!Number.isInteger(minutes) || minutes < 1) {
    throw new RangeError(
      `The meeting length must be a whole number of minutes, at least 1, got ${minutes}`,
    );
  }
}

/**
 * Checks everyone's busy times. A meeting needs at least one person: an empty list is almost
 * certainly a mistake by the caller, so it is refused rather than answered with 09:00.
 */
export function assertValidPeople(people: readonly (readonly Interval[])[]): void {
  if (!Array.isArray(people) || people.length === 0) {
    throw new RangeError(
      `people must be a list with at least one person's busy times, got ${Array.isArray(people) ? 'an empty list' : String(people)}`,
    );
  }
  people.forEach((busy, i) => assertValidBusyTimes(busy, `people[${i}]`));
}
