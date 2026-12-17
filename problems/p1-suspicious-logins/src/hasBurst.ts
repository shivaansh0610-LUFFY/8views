import { assertLoginTime, assertValidRule, DEFAULT_RULE, type BurstRule } from './rule.js';

/**
 * Level 1. Given one user's login times in seconds, earliest first, returns true if
 * `rule.limit` of them fall within `rule.windowSeconds` (by default 3 within 600 s).
 *
 * Only logins next to each other in the list need checking. If any `limit` logins fit
 * in the window, so do the `limit` consecutive logins that start at the first of them:
 * the list is sorted, so the logins in between are no later than the last one.
 *
 * Time O(n) and memory O(1), for n logins.
 */
export function hasBurst(sortedTimes: readonly number[], rule: BurstRule = DEFAULT_RULE): boolean {
  assertValidRule(rule);
  assertSorted(sortedTimes);

  const { limit, windowSeconds } = rule;
  for (let first = 0; first + limit - 1 < sortedTimes.length; first++) {
    const last = first + limit - 1;
    if (sortedTimes[last]! - sortedTimes[first]! <= windowSeconds) return true;
  }
  return false;
}

/** Unsorted input would give a wrong answer without any error, so it is refused. */
function assertSorted(times: readonly number[]): void {
  for (let i = 0; i < times.length; i++) {
    const time = times[i]!;
    assertLoginTime(time, `at position ${i}`);
    const previous = times[i - 1];
    if (previous !== undefined && time < previous) {
      throw new RangeError(
        `Login times must be sorted, earliest first: ${time} at position ${i} comes after ${previous}`,
      );
    }
  }
}
