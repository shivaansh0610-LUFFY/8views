import { assertLoginTime, assertValidRule, DEFAULT_RULE, type BurstRule } from './rule.js';

/**
 * Level 3. Checks each login as it arrives. Logins are assumed to arrive in time order.
 *
 * For each user it keeps only their last `limit + 1` login times. If an older login were in
 * a later window, these `limit + 1` would be too, and the user would be over the limit
 * either way: older logins never change the answer. And `limit + 1` is enough to tell
 * "exactly at the limit" (just crossed) from "already over it".
 *
 * Each login costs O(limit), however many logins came before. Memory is O(limit) per user.
 */
export class LoginMonitor {
  private readonly rule: BurstRule;
  private readonly recentTimes = new Map<string, number[]>();

  constructor(rule: BurstRule = DEFAULT_RULE) {
    assertValidRule(rule);
    this.rule = { ...rule }; // a copy, so the caller changing their object changes nothing here
  }

  /**
   * Records a login and returns true if this login takes the user to the limit: exactly
   * `limit` of their logins in the window that ends now. Later logins in the same burst
   * return false, so each burst is reported once.
   */
  record(userId: string, at: number): boolean {
    assertLoginTime(at, `for user ${userId}`);
    const times = this.recentTimes.get(userId) ?? [];
    times.push(at);
    if (times.length > this.rule.limit + 1) times.shift();
    this.recentTimes.set(userId, times);

    const windowStart = at - this.rule.windowSeconds;
    const inWindow = times.filter((time) => time >= windowStart).length;
    return inWindow === this.rule.limit;
  }
}
