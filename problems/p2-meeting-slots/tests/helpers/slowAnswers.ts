import { MINUTES_IN_DAY, type Interval } from '../../src/interval.js';

/**
 * Slow, obviously correct answers to compare the real code with. They look at every
 * minute of the day one by one, so there is no sorting or merging to get wrong.
 */

/** For each minute of the day, true if any of the blocks covers it. */
export function busyMinutes(busy: readonly Interval[]): boolean[] {
  const busyAt = new Array<boolean>(MINUTES_IN_DAY).fill(false);
  for (const { start, end } of busy) {
    for (let minute = start; minute < end; minute++) busyAt[minute] = true;
  }
  return busyAt;
}

/** The free blocks inside `day`, built one free minute at a time. */
export function freeBlocksSlowly(busy: readonly Interval[], day: Interval): Interval[] {
  const busyAt = busyMinutes(busy);
  const free: Interval[] = [];
  for (let minute = day.start; minute < day.end; minute++) {
    if (busyAt[minute]) continue;
    const last = free.at(-1);
    if (last && last.end === minute) last.end++;
    else free.push({ start: minute, end: minute + 1 });
  }
  return free;
}

/** Tries every start minute, earliest first, and checks every minute of the slot. */
export function earliestCommonSlotSlowly(
  people: readonly (readonly Interval[])[],
  minutes: number,
  day: Interval,
): Interval | null {
  const busyAt = busyMinutes(people.flat());
  for (let start = day.start; start + minutes <= day.end; start++) {
    let everyoneFree = true;
    for (let minute = start; minute < start + minutes; minute++) {
      if (busyAt[minute]) everyoneFree = false;
    }
    if (everyoneFree) return { start, end: start + minutes };
  }
  return null;
}
