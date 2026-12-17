import type { Login } from '../../src/findSuspiciousUsers.js';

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

/** A shuffled copy (Fisher–Yates). */
export function shuffle<T>(random: () => number, items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(random, 0, i);
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

/**
 * Gaps between one user's logins, chosen so that random lists often land exactly on the
 * 600-second boundary (300 + 300) or one second either side of it.
 */
const EDGE_GAPS = [0, 1, 299, 300, 301, 599, 600, 601];

export function randomGap(random: () => number): number {
  return random() < 0.5 ? pickOne(random, EDGE_GAPS) : randomInt(random, 0, 400);
}

/** Login times, earliest first. */
export function randomSortedTimes(random: () => number, count: number): number[] {
  const times: number[] = [];
  let time = randomInt(random, 0, 1000);
  for (let i = 0; i < count; i++) {
    time += randomGap(random);
    times.push(time);
  }
  return times;
}

/**
 * A stream in time order: each login is 0 to 2,000 s after the one before, often exactly
 * on or next to the 600 s boundary, and long gaps let users be forgotten.
 */
export function randomStream(random: () => number, users: number, logins: number): Login[] {
  const steps = [0, 0, 1, 5, 50, 299, 300, 301, 599, 600, 601, 2000];
  const stream: Login[] = [];
  let at = randomInt(random, 0, 1000);
  for (let i = 0; i < logins; i++) {
    at += pickOne(random, steps);
    stream.push({ userId: `user-${randomInt(random, 1, users)}`, at });
  }
  return stream;
}

/**
 * The same stream in the same arrival order, but some logins happened up to
 * `maxLateSeconds` earlier than their place in the stream suggests: they arrive late.
 */
export function withLateLogins(
  random: () => number,
  stream: readonly Login[],
  maxLateSeconds: number,
): Login[] {
  return stream.map((login) =>
    random() < 0.3 ? { ...login, at: login.at - randomInt(random, 0, maxLateSeconds) } : login,
  );
}
