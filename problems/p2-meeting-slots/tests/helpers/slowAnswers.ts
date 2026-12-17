import type { Meeting, Person, TimeRange } from '../../src/bestSlotAcrossTimeZones.js';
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

/**
 * Tries every start minute and, for each person, checks every minute of the slot. Keeps the
 * first start with the most people free.
 */
export function bestSlotSlowly(
  people: readonly (readonly Interval[])[],
  minutes: number,
  day: Interval,
): { start: number; end: number; canAttend: number[]; cannotAttend: number[] } | null {
  const busyAt = people.map((busy) => busyMinutes(busy));
  let best: { start: number; end: number; canAttend: number[]; cannotAttend: number[] } | null =
    null;
  for (let start = day.start; start + minutes <= day.end; start++) {
    const canAttend: number[] = [];
    const cannotAttend: number[] = [];
    busyAt.forEach((personBusyAt, person) => {
      let free = true;
      for (let minute = start; minute < start + minutes && free; minute++) {
        if (personBusyAt[minute]) free = false;
      }
      (free ? canAttend : cannotAttend).push(person);
    });
    if (canAttend.length > (best?.canAttend.length ?? 0)) {
      best = { start, end: start + minutes, canAttend, cannotAttend };
    }
  }
  return best;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Level 4, minute by minute. For every minute of the range it reads each person's own
 * clock and weekday with `Intl`, and checks their working hours, working days and busy
 * times directly. It knows nothing of offsets or of turning local times into moments.
 *
 * It agrees with the real code whenever working hours start and end at clock times that
 * happen exactly once that day; the hand-written tests cover times in a clock change.
 * The range must start on a whole minute.
 */
export function bestSlotAcrossTimeZonesSlowly(
  people: readonly Person[],
  minutes: number,
  range: TimeRange,
): Meeting | null {
  const rangeStart = range.start.getTime();
  const length = Math.floor((range.end.getTime() - rangeStart) / 60_000);

  // freeFor[p][t]: for how many minutes in a row person p is free from minute t of the range.
  const freeFor = people.map((person) => {
    const days = person.workingDays ?? [1, 2, 3, 4, 5];
    const { start, end } = person.workingHours;
    const format = new Intl.DateTimeFormat('en-US', {
      timeZone: person.timeZone,
      hourCycle: 'h23',
      weekday: 'short',
      hour: 'numeric',
      minute: 'numeric',
    });
    const run = new Array<number>(length + 1).fill(0);
    for (let t = length - 1; t >= 0; t--) {
      const moment = rangeStart + t * 60_000;
      const parts = Object.fromEntries(format.formatToParts(moment).map((p) => [p.type, p.value]));
      const weekday = WEEKDAYS.indexOf(parts.weekday!);
      const clock = Number(parts.hour) * 60 + Number(parts.minute);
      const yesterday = (weekday + 6) % 7;
      const working =
        end > start
          ? days.includes(weekday) && start <= clock && clock < end
          : (days.includes(weekday) && clock >= start) || (days.includes(yesterday) && clock < end);
      const busy = person.busy.some(
        (time) => time.start.getTime() < moment + 60_000 && time.end.getTime() > moment,
      );
      run[t] = working && !busy ? run[t + 1]! + 1 : 0;
    }
    return run;
  });

  let best: Meeting | null = null;
  for (let t = 0; t + minutes <= length; t++) {
    const canAttend: number[] = [];
    const cannotAttend: number[] = [];
    freeFor.forEach((run, person) => (run[t]! >= minutes ? canAttend : cannotAttend).push(person));
    if (canAttend.length > (best?.canAttend.length ?? 0)) {
      const start = new Date(rangeStart + t * 60_000);
      best = { start, end: new Date(start.getTime() + minutes * 60_000), canAttend, cannotAttend };
    }
  }
  return best;
}
