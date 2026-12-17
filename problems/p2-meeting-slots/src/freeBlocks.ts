import {
  assertValidBusyTimes,
  assertValidInterval,
  WORKING_DAY,
  type Interval,
} from './interval.js';

/**
 * Level 1. Given one person's busy times, in any order and possibly overlapping, returns
 * their free blocks within the working day (09:00–18:00 unless `day` says otherwise),
 * earliest first.
 *
 * Time O(n log n) and memory O(n), for n busy blocks: sorting is the cost, the rest is one
 * pass.
 */
export function freeBlocks(busy: readonly Interval[], day: Interval = WORKING_DAY): Interval[] {
  assertValidInterval(day, 'day');
  assertValidBusyTimes(busy, 'busy');
  return freeWithin(busy, day);
}

/**
 * The parts of `range` that no busy block covers, earliest first. Busy blocks may be in
 * any order, may overlap or touch, and may reach outside `range`. Blocks that touch leave
 * no gap, so no free block is ever 0 minutes long.
 *
 * It does not check its input; the callers do. Levels 2–4 use it too.
 */
export function freeWithin(busy: readonly Interval[], range: Interval): Interval[] {
  // Keep only the part of each block inside the range. This makes copies, so sorting
  // below does not reorder the caller's list.
  const inside: Interval[] = [];
  for (const block of busy) {
    const start = Math.max(block.start, range.start);
    const end = Math.min(block.end, range.end);
    if (start < end) inside.push({ start, end });
  }
  inside.sort((a, b) => a.start - b.start);

  const free: Interval[] = [];
  let freeFrom = range.start; // everything before this is busy or already returned
  for (const block of inside) {
    if (block.start > freeFrom) free.push({ start: freeFrom, end: block.start });
    // Math.max, not block.end: a block inside an earlier, longer block must not move
    // freeFrom back.
    freeFrom = Math.max(freeFrom, block.end);
  }
  if (freeFrom < range.end) free.push({ start: freeFrom, end: range.end });
  return free;
}
