import { hasBurst } from './hasBurst.js';
import { assertLoginTime, assertValidRule, DEFAULT_RULE, type BurstRule } from './rule.js';

export interface Login {
  userId: string;
  /** Seconds. */
  at: number;
}

/**
 * Level 2. Returns the id of every user who has a burst (by default 3 logins within
 * 600 s), each once, in the order the users first appear in `logins`. The logins can
 * be in any order, with users mixed together.
 *
 * Group the times by user, sort each user's times, then use the Level 1 check.
 *
 * Time O(n log n) at worst, when one user has all n logins; sorting k_i times per user
 * costs k_i log k_i, and those add up to at most n log n. Memory O(n): the grouped times.
 */
export function findSuspiciousUsers(
  logins: readonly Login[],
  rule: BurstRule = DEFAULT_RULE,
): string[] {
  assertValidRule(rule);
  const suspicious: string[] = [];
  for (const [userId, times] of groupTimesByUser(logins)) {
    // Compare as numbers: the default sort compares as text, putting 100 before 9.
    times.sort((a, b) => a - b);
    if (hasBurst(times, rule)) suspicious.push(userId);
  }
  return suspicious;
}

/**
 * A Map rather than a plain object: user ids such as "__proto__" or "constructor"
 * would clash with what every object already has.
 */
function groupTimesByUser(logins: readonly Login[]): Map<string, number[]> {
  const timesByUser = new Map<string, number[]>();
  logins.forEach(({ userId, at }, index) => {
    assertLoginTime(at, `of login ${index}`);
    const times = timesByUser.get(userId);
    if (times) times.push(at);
    else timesByUser.set(userId, [at]);
  });
  return timesByUser;
}
