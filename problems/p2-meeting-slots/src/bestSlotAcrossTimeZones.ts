import { mostPeopleFree } from './bestSlot.js';
import { freeWithin } from './freeBlocks.js';
import { assertValidLength, type Interval } from './interval.js';
import { assertTimeZone, DAY_MS, localDayAt, MINUTE_MS, momentOf, weekdayOf } from './timeZones.js';

/** A span of real time. `Date`s are moments, whatever time zone they were written in. */
export interface TimeRange {
  start: Date;
  end: Date;
}

/**
 * Working hours on a person's own clock, in whole minutes since midnight: 09:00–18:00 is
 * `{ start: 540, end: 1080 }`. Not an `Interval`, because the end may come before the start:
 * that means the hours cross midnight, so 22:00–06:00 is `{ start: 1320, end: 360 }`.
 * The start is 0–1439, the end 0–1440, and they are never equal.
 */
export interface WorkingHours {
  start: number;
  end: number;
}

export interface Person {
  /** The person's time zone, as an IANA name such as 'Asia/Kolkata' or 'America/New_York'. */
  timeZone: string;
  workingHours: WorkingHours;
  /**
   * The days they work, on their own calendar: 0 is Sunday, 6 is Saturday. Hours that
   * cross midnight belong to the day they start. Monday to Friday if left out.
   */
  workingDays?: readonly number[];
  /** Busy times as real moments, as a calendar service gives them. */
  busy: readonly TimeRange[];
}

export interface Meeting extends TimeRange {
  /** Positions in the list of people (from 0) of those free for the whole meeting, in order. */
  canAttend: number[];
  /** Positions of everyone else. Empty when everyone can come. */
  cannotAttend: number[];
}

export const MONDAY_TO_FRIDAY: readonly number[] = Object.freeze([1, 2, 3, 4, 5]);

/** The longest range searched. The counting uses one place per minute of the range. */
export const MAX_RANGE_DAYS = 31;

/**
 * Level 4. Like Level 3, for people in different time zones with their own working hours:
 * the earliest `minutes`-long meeting within `range` when everyone is free, or else when
 * the most people are, and who can come. `null` only when nobody at all is free for
 * `minutes` within the range.
 *
 * Each person's working hours are turned into real moments for every local day that
 * touches the range, with that day's offset (so daylight saving time is followed). Their
 * free time is then the working time minus their busy times. From there it is Level 3's
 * counting, on the minutes since the start of the range instead of since midnight.
 *
 * Moments are rounded to whole minutes, always towards less free time: busy times
 * outwards and working hours inwards. The range starts at its first whole minute.
 *
 * Time O(n log k + p × d + m) and memory O(n + p × d + m), for n busy blocks, k the most
 * one person has, p people, d days in the range and m minutes in the range. The slow part,
 * looking up offsets, is done once per time zone and working hours, not once per person.
 */
export function bestSlotAcrossTimeZones(
  people: readonly Person[],
  minutes: number,
  range: TimeRange,
): Meeting | null {
  assertValidPeople(people);
  assertValidLength(minutes);
  assertValidRange(range);

  // Up to the next whole minute, so that a range starting "now" gives meetings on whole
  // minutes (in every time zone whose offset is whole minutes, which is all of them today).
  const rangeStart = Math.ceil(range.start.getTime() / MINUTE_MS) * MINUTE_MS;
  const rangeEnd = range.end.getTime();
  const wholeRange: Interval = {
    start: 0,
    end: Math.max(0, Math.floor((rangeEnd - rangeStart) / MINUTE_MS)),
  };
  const minutesIn = (moment: number) => (moment - rangeStart) / MINUTE_MS; // may be fractional

  // People in the same zone with the same hours and days are away from work at the same
  // moments, so that is worked out once for all of them: looking up a zone's offset is the
  // slowest step here.
  const notWorkingFor = new Map<string, Interval[]>();
  const freeTimes = people.map((person) => {
    const { timeZone, workingHours, workingDays = MONDAY_TO_FRIDAY } = person;
    const key = JSON.stringify([timeZone, workingHours.start, workingHours.end, workingDays]);
    let notWorking = notWorkingFor.get(key);
    if (!notWorking) {
      const working = workingTimes(person, rangeStart, rangeEnd).map((time) => ({
        start: Math.ceil(minutesIn(time.start)),
        end: Math.floor(minutesIn(time.end)),
      }));
      notWorking = freeWithin(working, wholeRange);
      notWorkingFor.set(key, notWorking);
    }
    const busy = person.busy.map((time) => ({
      start: Math.floor(minutesIn(time.start.getTime())),
      end: Math.ceil(minutesIn(time.end.getTime())),
    }));
    return freeWithin([...notWorking, ...busy], wholeRange);
  });

  const best = mostPeopleFree(freeTimes, minutes, wholeRange);
  if (!best) return null;
  return {
    start: new Date(rangeStart + best.start * MINUTE_MS),
    end: new Date(rangeStart + best.end * MINUTE_MS),
    canAttend: best.canAttend,
    cannotAttend: best.cannotAttend,
  };
}

/**
 * One person's working hours as real moments, for every local day that could overlap the
 * range: from the day before it starts (a night shift begun then may still be going on)
 * to the day it ends.
 */
function workingTimes(
  person: Person,
  rangeStart: number,
  rangeEnd: number,
): { start: number; end: number }[] {
  const { timeZone, workingHours, workingDays = MONDAY_TO_FRIDAY } = person;
  const crossesMidnight = workingHours.end <= workingHours.start;
  const times: { start: number; end: number }[] = [];
  const lastDay = localDayAt(timeZone, rangeEnd);
  for (let day = localDayAt(timeZone, rangeStart) - 1; day <= lastDay; day++) {
    if (!workingDays.includes(weekdayOf(day))) continue;
    times.push({
      start: momentOf(timeZone, day, workingHours.start),
      end: momentOf(timeZone, crossesMidnight ? day + 1 : day, workingHours.end),
    });
  }
  return times;
}

function assertValidPeople(people: readonly Person[]): void {
  if (!Array.isArray(people) || people.length === 0) {
    throw new RangeError('people must be a list with at least one person');
  }
  people.forEach((person, i) => {
    const name = `people[${i}]`;
    if (typeof person !== 'object' || person === null) {
      throw new TypeError(`${name} must be a person, got ${String(person)}`);
    }
    assertTimeZone(person.timeZone, `${name}.timeZone`);

    const { start, end } = person.workingHours ?? {};
    const isMinute = (value: unknown, max: number) =>
      Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max;
    if (!isMinute(start, 1439) || !isMinute(end, 1440) || start === end) {
      throw new RangeError(
        `${name}.workingHours must be whole minutes since midnight, start 0-1439 and end 0-1440, and not equal, got start ${String(start)}, end ${String(end)}`,
      );
    }

    const days = person.workingDays ?? MONDAY_TO_FRIDAY;
    if (
      !Array.isArray(days) ||
      !days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    ) {
      throw new RangeError(
        `${name}.workingDays must be a list of days from 0 (Sunday) to 6 (Saturday), got ${JSON.stringify(days)}`,
      );
    }

    if (!Array.isArray(person.busy)) {
      throw new TypeError(`${name}.busy must be an array of busy times`);
    }
    for (let j = 0; j < person.busy.length; j++) {
      assertValidTimeRange(person.busy[j]!, `${name}.busy[${j}]`);
    }
  });
}

function assertValidTimeRange(time: TimeRange, name: string): void {
  const start = time?.start;
  const end = time?.end;
  if (
    !(start instanceof Date) ||
    !(end instanceof Date) ||
    isNaN(start.getTime()) ||
    isNaN(end.getTime())
  ) {
    throw new RangeError(`${name} must have a start and an end that are valid Dates`);
  }
  if (end < start) {
    throw new RangeError(
      `${name} ends before it starts: start ${start.toISOString()}, end ${end.toISOString()}`,
    );
  }
}

function assertValidRange(range: TimeRange): void {
  assertValidTimeRange(range, 'range');
  if (range.end.getTime() - range.start.getTime() > MAX_RANGE_DAYS * DAY_MS) {
    throw new RangeError(`range must be at most ${MAX_RANGE_DAYS} days long`);
  }
}
