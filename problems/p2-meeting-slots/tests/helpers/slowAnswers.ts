import { WORKING_DAY, type Interval } from '../../src/interval.js';

/**
 * Slow, obviously correct answers to compare the real code with. They look at every minute
 * of the day one by one, so there is no sorting or merging to get wrong.
 */

const { start: DAY_START, end: DAY_END } = WORKING_DAY;

/** For each minute of the day (0 to 1439), true if any of the blocks covers it. */
function busyMinutes(busy: readonly Interval[]): boolean[] {
  const busyAt = new Array<boolean>(24 * 60).fill(false);
  for (const { start, end } of busy) {
    for (let minute = start; minute < end; minute++) busyAt[minute] = true;
  }
  return busyAt;
}

function isFree(busyAt: boolean[], start: number, minutes: number): boolean {
  for (let minute = start; minute < start + minutes; minute++) {
    if (busyAt[minute]) return false;
  }
  return true;
}

/** The free blocks of the working day, built one free minute at a time. */
export function freeBlocksSlowly(busy: readonly Interval[]): Interval[] {
  const busyAt = busyMinutes(busy);
  const free: Interval[] = [];
  for (let minute = DAY_START; minute < DAY_END; minute++) {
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
): Interval | null {
  const busyAt = busyMinutes(people.flat());
  for (let start = DAY_START; start + minutes <= DAY_END; start++) {
    if (isFree(busyAt, start, minutes)) return { start, end: start + minutes };
  }
  return null;
}

/** Tries every start minute and checks every person. Keeps the first with the most free. */
export function bestSlotSlowly(people: readonly (readonly Interval[])[], minutes: number) {
  const busyAt = people.map((busy) => busyMinutes(busy));
  let best = null;
  for (let start = DAY_START; start + minutes <= DAY_END; start++) {
    const canAttend: number[] = [];
    const cannotAttend: number[] = [];
    busyAt.forEach((personBusyAt, person) => {
      (isFree(personBusyAt, start, minutes) ? canAttend : cannotAttend).push(person);
    });
    if (canAttend.length > (best?.canAttend.length ?? 0)) {
      best = { start, end: start + minutes, canAttend, cannotAttend };
    }
  }
  return best;
}
