import type { Interval } from '../../src/interval.js';

const MINUTES_IN_DAY = 24 * 60;

/**
 * A small seeded random number generator (mulberry32). Random tests use it so that a
 * failure can be repeated exactly: the same seed gives the same inputs.
 */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomInt(random: () => number, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

export function pickOne<T>(random: () => number, items: readonly T[]): T {
  return items[randomInt(random, 0, items.length - 1)]!;
}

/** Minutes where mistakes are likely: midnight, and either side of 09:00 and 18:00. */
const EDGE_MINUTES = [0, 1, 539, 540, 541, 1079, 1080, 1081, 1439, 1440];
const LENGTHS = [0, 1, 2, 15, 30, 59, 60, 61, 90, 120, 300];

/**
 * One random busy block somewhere in the day. Starts often fall on an edge minute, and
 * lengths are often round, so blocks often touch, nest, or end exactly at 09:00 or 18:00.
 */
export function randomBlock(random: () => number): Interval {
  const start =
    random() < 0.3 ? pickOne(random, EDGE_MINUTES) : randomInt(random, 0, MINUTES_IN_DAY);
  const length = random() < 0.7 ? pickOne(random, LENGTHS) : randomInt(random, 0, 600);
  return { start, end: Math.min(start + length, MINUTES_IN_DAY) };
}

export function randomBusyTimes(random: () => number, count: number): Interval[] {
  return Array.from({ length: count }, () => randomBlock(random));
}

/** `time('09:30')` is 570, so tests can be read as clock times. */
export function time(clock: string): number {
  const [hours, minutes] = clock.split(':').map(Number);
  return hours! * 60 + minutes!;
}

/** `block('09:00', '10:30')` is `{ start: 540, end: 630 }`. */
export function block(from: string, to: string): Interval {
  return { start: time(from), end: time(to) };
}

/** Several people, each with their own random busy times. */
export function randomPeople(
  random: () => number,
  people: number,
  maxBlocksEach: number,
): Interval[][] {
  return Array.from({ length: people }, () =>
    randomBusyTimes(random, randomInt(random, 0, maxBlocksEach)),
  );
}
