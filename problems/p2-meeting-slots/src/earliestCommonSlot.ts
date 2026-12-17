import { freeWithin } from './freeBlocks.js';
import {
  assertValidInterval,
  assertValidLength,
  assertValidPeople,
  WORKING_DAY,
  type Interval,
} from './interval.js';

/**
 * Level 2. Given each person's busy times, returns the earliest `minutes`-long slot within
 * the working day when everyone is free, or `null` if there is none. `null` is the only
 * way it says "no slot": it never returns a made-up or shorter slot.
 *
 * Everyone is free exactly when nobody is busy. So all the busy blocks go into one list,
 * Level 1 finds the free blocks of that list, and the first one at least `minutes` long
 * holds the slot, from its start.
 *
 * Time O(n log n) and memory O(n), for n busy blocks of all people together.
 */
export function earliestCommonSlot(
  people: readonly (readonly Interval[])[],
  minutes: number,
  day: Interval = WORKING_DAY,
): Interval | null {
  assertValidPeople(people);
  assertValidLength(minutes);
  assertValidInterval(day, 'day');

  for (const free of freeWithin(people.flat(), day)) {
    if (free.end - free.start >= minutes) return { start: free.start, end: free.start + minutes };
  }
  return null;
}
