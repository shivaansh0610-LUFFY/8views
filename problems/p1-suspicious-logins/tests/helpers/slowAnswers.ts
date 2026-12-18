import type { Login } from '../../src/findSuspiciousUsers.js';
import type { BurstRule } from '../../src/rule.js';

/**
 * The slow, obvious answers that the fast code is checked against. Both compare every
 * login with every other: O(n²).
 */

/** For each login, count the logins from it to `windowSeconds` later. */
export function hasBurstSlowly(times: readonly number[], rule: BurstRule): boolean {
  return times.some(
    (start) =>
      times.filter((time) => time >= start && time - start <= rule.windowSeconds).length >=
      rule.limit,
  );
}

/** For each login of a stream, whether exactly `limit` of its user's logins so far are in the window ending at it. */
export function crossedSlowly(stream: readonly Login[], rule: BurstRule): boolean[] {
  return stream.map((login, position) => {
    const inWindow = stream
      .slice(0, position + 1)
      .filter(
        (other) => other.userId === login.userId && other.at >= login.at - rule.windowSeconds,
      ).length;
    return inWindow === rule.limit;
  });
}
