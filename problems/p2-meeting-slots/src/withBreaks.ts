import { assertValidBusyTimes, MINUTES_IN_DAY, type Interval } from './interval.js';

/**
 * Going further: breaks between meetings. Returns the busy blocks made `minutes` longer at
 * both ends (but not past midnight), so that any slot found among them leaves at least
 * `minutes` free before and after every other meeting. Use it on the busy times of the
 * people who want breaks, then search as usual:
 *
 *   earliestCommonSlot(people.map((busy) => withBreaks(busy, 10)), 30);
 *
 * Working hours themselves need no break, so 09:00 and 18:00 are not moved.
 */
export function withBreaks(busy: readonly Interval[], minutes: number): Interval[] {
  assertValidBusyTimes(busy, 'busy');
  if (!Number.isInteger(minutes) || minutes < 0) {
    throw new RangeError(`The break must be a whole number of minutes, at least 0, got ${minutes}`);
  }
  return busy
    .filter((block) => block.end > block.start) // a 0-minute meeting needs no break
    .map((block) => ({
      start: Math.max(0, block.start - minutes),
      end: Math.min(MINUTES_IN_DAY, block.end + minutes),
    }));
}
