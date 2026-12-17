import type { BurstRule } from '../../src/rule.js';

/**
 * The slow, obvious answer that the fast code is checked against.
 *
 * Every burst has a first login. So for each login, count the logins from it to
 * `windowSeconds` later (itself included). The order of `times` does not matter.
 * O(n²): it compares every login with every other.
 */
export function hasBurstSlowly(times: readonly number[], rule: BurstRule): boolean {
  return times.some(
    (start) =>
      times.filter((time) => time >= start && time - start <= rule.windowSeconds).length >=
      rule.limit,
  );
}
