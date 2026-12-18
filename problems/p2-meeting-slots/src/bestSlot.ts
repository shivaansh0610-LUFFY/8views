import { findFreeBlocks } from './freeBlocks.js';
import { assertValidLength, assertValidPeople, WORKING_DAY, type Interval } from './interval.js';

export interface BestSlot extends Interval {
  /** Positions in the list of people (from 0) of those free for the whole slot. */
  canAttend: number[];
  /** Positions of everyone else. Empty when everyone can come. */
  cannotAttend: number[];
}

/**
 * Level 3. The earliest slot of `minutes` within 09:00–18:00 when the most people are free,
 * and who can and cannot come. When a slot fits everyone, it is the same slot as Level 2.
 * Returns `null` only when nobody is free for that long.
 *
 * Time O(n log k + m) and memory O(n + m), for n busy blocks of all people together, k the
 * most blocks one person has (each person's blocks are sorted on their own, in Level 1),
 * and m = 540, the minutes in the working day.
 */
export function bestSlot(
  people: readonly (readonly Interval[])[],
  minutes: number,
): BestSlot | null {
  assertValidPeople(people);
  assertValidLength(minutes);

  const freeTimes = people.map((busy) => findFreeBlocks(busy));
  const start = startWithMostPeople(freeTimes, minutes);
  if (start === null) return null;

  const end = start + minutes;
  const canAttend: number[] = [];
  const cannotAttend: number[] = [];
  freeTimes.forEach((blocks, person) => {
    const free = blocks.some((block) => block.start <= start && end <= block.end);
    (free ? canAttend : cannotAttend).push(person);
  });
  return { start, end, canAttend, cannotAttend };
}

/**
 * The earliest start minute at which the most people could come, or `null` if nobody can.
 *
 * A free block from `f` to `g` lets its person start the meeting at any minute from `f` to
 * `g - minutes`. So `changes` has one place per start minute: +1 at `f` and -1 just after
 * `g - minutes`. Adding it up from the left gives how many people could come at each start.
 * Each person's free blocks never overlap or touch, so nobody is counted twice.
 */
function startWithMostPeople(freeTimes: readonly Interval[][], minutes: number): number | null {
  const { start: dayStart, end: dayEnd } = WORKING_DAY;
  const lastStart = dayEnd - minutes;
  if (lastStart < dayStart) return null; // longer than the working day

  const changes = new Int32Array(lastStart - dayStart + 2);
  for (const blocks of freeTimes) {
    for (const free of blocks) {
      const latestStart = free.end - minutes;
      if (latestStart < free.start) continue; // too short for the meeting
      changes[free.start - dayStart]! += 1;
      changes[latestStart - dayStart + 1]! -= 1;
    }
  }

  let couldCome = 0;
  let most = 0;
  let bestStart: number | null = null;
  for (let start = dayStart; start <= lastStart; start++) {
    couldCome += changes[start - dayStart]!;
    if (couldCome > most) {
      most = couldCome; // only strictly more, so a tie keeps the earlier start
      bestStart = start;
    }
  }
  return bestStart;
}
