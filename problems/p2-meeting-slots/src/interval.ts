/**
 * A block of time in whole minutes since midnight, from `start` up to but not including
 * `end`. A meeting from 09:00 to 10:00 is `{ start: 540, end: 600 }`: the person is free
 * again at 10:00, so a meeting can start the minute another one ends.
 */
export interface Interval {
  start: number;
  end: number;
}

/** The working day from the task, 09:00–18:00. Frozen so no caller can change it. */
export const WORKING_DAY: Readonly<Interval> = Object.freeze({ start: 9 * 60, end: 18 * 60 });

function isMinuteOfDay(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 24 * 60;
}

/** Each busy block must be whole minutes from 0 to 1440, and must not end before it starts. */
export function assertValidBusyTimes(busy: readonly Interval[], name: string): void {
  if (!Array.isArray(busy)) {
    throw new TypeError(`${name} must be a list of busy blocks, got ${String(busy)}`);
  }
  busy.forEach((block, i) => {
    const start: unknown = block?.start;
    const end: unknown = block?.end;
    if (!isMinuteOfDay(start) || !isMinuteOfDay(end) || end < start) {
      throw new RangeError(
        `${name}[${i}] must be whole minutes from 0 to 1440 and not end before it starts, got start ${String(start)}, end ${String(end)}`,
      );
    }
  });
}

/** A meeting needs at least one person: an empty list is almost certainly a mistake. */
export function assertValidPeople(people: readonly (readonly Interval[])[]): void {
  if (!Array.isArray(people) || people.length === 0) {
    throw new RangeError('people must be a list with at least one person');
  }
  people.forEach((busy, i) => assertValidBusyTimes(busy, `people[${i}]`));
}

export function assertValidLength(minutes: number): void {
  if (!Number.isInteger(minutes) || minutes < 1) {
    throw new RangeError(
      `The meeting length must be a whole number of minutes, at least 1, got ${minutes}`,
    );
  }
}
