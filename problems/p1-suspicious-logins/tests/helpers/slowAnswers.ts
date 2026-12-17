import type { Login } from '../../src/findSuspiciousUsers.js';
import type { LoginVerdict } from '../../src/LoginMonitor.js';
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

/**
 * For each login of a stream in time order, the Level 3 answer found by counting by hand:
 * how many of this user's logins so far (this one included) are within `windowSeconds`
 * before it. O(n²).
 */
export function verdictsSlowly(stream: readonly Login[], rule: BurstRule): LoginVerdict[] {
  return stream.map((login, position) => {
    const inWindow = stream
      .slice(0, position + 1)
      .filter(
        (other) => other.userId === login.userId && other.at >= login.at - rule.windowSeconds,
      ).length;
    if (inWindow < rule.limit) return 'under';
    if (inWindow === rule.limit) return 'crossed';
    return 'still-over';
  });
}

/** Each login counted at its user's latest time so far, as the monitors count a late login. */
export function countedAtLatestTime(stream: readonly Login[]): Login[] {
  const latest = new Map<string, number>();
  return stream.map(({ userId, at }) => {
    const time = Math.max(at, latest.get(userId) ?? at);
    latest.set(userId, time);
    return { userId, at: time };
  });
}
