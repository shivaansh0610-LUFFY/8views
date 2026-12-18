import { findFreeBlocks } from './freeBlocks.js';
import { assertValidLength, assertValidPeople, type Interval } from './interval.js';

/**
 * Level 2. The earliest slot of `minutes` within 09:00–18:00 when everyone is free, or
 * `null` if there is none.
 *
 * Everyone is free exactly when nobody is busy. So put everyone's busy blocks into one list
 * and find its free blocks with Level 1: the first one long enough holds the answer.
 *
 * Time O(n log n) and memory O(n), for n busy blocks of all people together.
 */
export function earliestCommonSlot(
  people: readonly (readonly Interval[])[],
  minutes: number,
): Interval | null {
  assertValidPeople(people);
  assertValidLength(minutes);
  const free = findFreeBlocks(people.flat());
  const slot = free.find((block) => block.end - block.start >= minutes);
  return slot ? { start: slot.start, end: slot.start + minutes } : null;
}
