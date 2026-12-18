import { assertValidBusyTimes, WORKING_DAY, type Interval } from './interval.js';

/**
 * Level 1. Given one person's busy times, in any order and possibly overlapping, returns
 * their free blocks within 09:00–18:00, earliest first.
 *
 * Time O(n log n) for n busy blocks (the sort), memory O(n).
 */
export function freeBlocks(busy: readonly Interval[]): Interval[] {
  assertValidBusyTimes(busy, 'busy');
  return findFreeBlocks(busy);
}

/**
 * The search itself, for input already checked. Levels 2 and 3 use it too. Blocks that
 * touch leave no gap, so no free block is ever 0 minutes long.
 */
export function findFreeBlocks(busy: readonly Interval[]): Interval[] {
  // Keep only the part of each block inside working hours. These are copies, so the sort
  // below does not reorder the caller's list.
  const inside: Interval[] = [];
  for (const block of busy) {
    const start = Math.max(block.start, WORKING_DAY.start);
    const end = Math.min(block.end, WORKING_DAY.end);
    if (start < end) inside.push({ start, end });
  }
  inside.sort((a, b) => a.start - b.start);

  const free: Interval[] = [];
  let freeFrom = WORKING_DAY.start; // everything before this is busy or already returned
  for (const block of inside) {
    if (block.start > freeFrom) free.push({ start: freeFrom, end: block.start });
    // Math.max, not block.end: a short block inside a longer one must not move it back.
    freeFrom = Math.max(freeFrom, block.end);
  }
  if (freeFrom < WORKING_DAY.end) free.push({ start: freeFrom, end: WORKING_DAY.end });
  return free;
}
