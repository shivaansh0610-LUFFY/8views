/** What counts as suspicious: `limit` logins by one user within `windowSeconds` (inclusive). */
export interface BurstRule {
  limit: number;
  windowSeconds: number;
}

/** The rule from the task: 3 logins within 10 minutes. Frozen so no caller can change it. */
export const DEFAULT_RULE: Readonly<BurstRule> = Object.freeze({ limit: 3, windowSeconds: 600 });

export function assertValidRule(rule: BurstRule): void {
  if (!Number.isInteger(rule.limit) || rule.limit < 1) {
    throw new RangeError(`limit must be a whole number of at least 1, got ${rule.limit}`);
  }
  if (!Number.isFinite(rule.windowSeconds) || rule.windowSeconds < 0) {
    throw new RangeError(`windowSeconds must be a number of at least 0, got ${rule.windowSeconds}`);
  }
}

/** NaN would make every comparison false and give a wrong answer silently, so it is refused. */
export function assertLoginTime(at: number, where: string): void {
  if (typeof at !== 'number' || !Number.isFinite(at)) {
    throw new TypeError(`The login time ${where} must be a number of seconds, got ${at}`);
  }
}
