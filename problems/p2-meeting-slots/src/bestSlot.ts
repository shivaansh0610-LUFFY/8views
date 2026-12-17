import { findCommonSlot } from './earliestCommonSlot.js';
import { freeWithin } from './freeBlocks.js';
import {
  assertValidInterval,
  assertValidLength,
  assertValidPeople,
  WORKING_DAY,
  type Interval,
} from './interval.js';

export interface BestSlot extends Interval {
  /** Positions in the list of people (from 0) of those free for the whole slot, in order. */
  canAttend: number[];
  /** Positions of everyone else. Empty when everyone can come. */
  cannotAttend: number[];
}

/**
 * Level 3. The earliest `minutes`-long slot within the working day when everyone is free,
 * the same slot as Level 2; and if no slot fits everyone, the earliest slot when the most
 * people are free. Says who can come and who cannot. Returns `null` only when nobody at
 * all is free for `minutes` in the day.
 *
 * Time O(n + m) when a slot fits everyone, otherwise O(n log k + m); memory O(n + m). For
 * n busy blocks of all people together, k the most blocks one person has, and m the
 * minutes in the working day (540).
 */
export function bestSlot(
  people: readonly (readonly Interval[])[],
  minutes: number,
  day: Interval = WORKING_DAY,
): BestSlot | null {
  assertValidPeople(people);
  assertValidLength(minutes);
  assertValidInterval(day, 'day');

  const common = findCommonSlot(people, minutes, day);
  if (common) return { ...common, canAttend: people.map((_, person) => person), cannotAttend: [] };

  // Each person's own free blocks (Level 1). Sorting k blocks per person costs
  // n log k for everyone, a little less than sorting all n blocks together.
  const freeTimes = people.map((busy) => freeWithin(busy, day));
  return mostPeopleFree(freeTimes, minutes, day);
}

/**
 * The counting behind Levels 3 and 4. `freeTimes` has each person's free blocks inside
 * `range`, as `freeWithin` returns them: sorted, and never overlapping or touching. That
 * matters: two touching blocks would hide a slot across the point where they touch, and
 * two overlapping ones would count the same person twice.
 *
 * A free block from `f` to `g` lets its person start the meeting at any minute from `f`
 * to `g - minutes`. So the array `changes` has one place per possible start minute: +1 at
 * `f`, and -1 just after `g - minutes`. Adding it up from the left gives, for each start
 * minute, how many people could come. The first largest total is the answer.
 */
export function mostPeopleFree(
  freeTimes: readonly (readonly Interval[])[],
  minutes: number,
  range: Interval,
): BestSlot | null {
  const lastStart = range.end - minutes;
  if (lastStart < range.start) return null; // longer than the whole range

  // changes[i] is for the start minute range.start + i. One extra place at the end for
  // the -1 of blocks that last until range.end.
  const changes = new Int32Array(lastStart - range.start + 2);
  for (const blocks of freeTimes) {
    for (const free of blocks) {
      const latestStart = free.end - minutes;
      if (latestStart < free.start) continue; // too short for the meeting
      const first = free.start - range.start;
      const afterLast = latestStart - range.start + 1;
      changes[first] = changes[first]! + 1;
      changes[afterLast] = changes[afterLast]! - 1;
    }
  }

  let couldCome = 0;
  let most = 0;
  let bestStart = range.start;
  for (let i = 0; i <= lastStart - range.start; i++) {
    couldCome += changes[i]!;
    if (couldCome > most) {
      most = couldCome; // strictly more, so a tie keeps the earlier start
      bestStart = range.start + i;
    }
  }
  if (most === 0) return null;

  const end = bestStart + minutes;
  const canAttend: number[] = [];
  const cannotAttend: number[] = [];
  freeTimes.forEach((blocks, person) => {
    const free = blocks.some((block) => block.start <= bestStart && end <= block.end);
    (free ? canAttend : cannotAttend).push(person);
  });
  return { start: bestStart, end, canAttend, cannotAttend };
}
