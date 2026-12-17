import {
  assertValidInterval,
  assertValidLength,
  assertValidPeople,
  WORKING_DAY,
  type Interval,
} from './interval.js';

/**
 * Level 2, made faster in Level 3. Given each person's busy times, returns the earliest
 * `minutes`-long slot within the working day when everyone is free, or `null` if there is
 * none. `null` is the only way it says "no slot": it never returns a shorter slot.
 *
 * Everyone is free exactly when no meeting is going on. The array `changes` has one place
 * per minute of the day: +1 where a meeting starts and -1 where it ends. Adding it up from
 * the left gives how many meetings are going on at each minute, and the first `minutes`
 * minutes in a row with none is the answer. There is no sort: times are whole minutes, and
 * a day has only m of them.
 *
 * Time O(n + m) and memory O(m), for n busy blocks of all people together and m minutes in
 * the working day (540). The first version, in Level 2, sorted all the blocks instead:
 * O(n log n), and about 15 times slower for 500 people (see the README).
 */
export function earliestCommonSlot(
  people: readonly (readonly Interval[])[],
  minutes: number,
  day: Interval = WORKING_DAY,
): Interval | null {
  assertValidPeople(people);
  assertValidLength(minutes);
  assertValidInterval(day, 'day');
  return findCommonSlot(people, minutes, day);
}

/** The search itself, for input already checked. Level 3 uses it too. */
export function findCommonSlot(
  people: readonly (readonly Interval[])[],
  minutes: number,
  day: Interval,
): Interval | null {
  // changes[i] is for the minute day.start + i. One extra place at the end, for meetings
  // that last until day.end.
  const changes = new Int32Array(day.end - day.start + 1);
  for (const busy of people) {
    for (const block of busy) {
      const start = Math.max(block.start, day.start);
      const end = Math.min(block.end, day.end);
      if (start >= end) continue; // outside working hours, or 0 minutes long
      changes[start - day.start] = changes[start - day.start]! + 1;
      changes[end - day.start] = changes[end - day.start]! - 1;
    }
  }

  let meetingsNow = 0;
  let freeSince = day.start; // nobody has been busy from here to the current minute
  for (let minute = day.start; minute < day.end; minute++) {
    meetingsNow += changes[minute - day.start]!;
    if (meetingsNow > 0) {
      freeSince = minute + 1;
    } else if (minute + 1 - freeSince >= minutes) {
      return { start: freeSince, end: freeSince + minutes };
    }
  }
  return null;
}
