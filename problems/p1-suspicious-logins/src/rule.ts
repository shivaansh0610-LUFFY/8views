/**
 * What counts as suspicious: `limit` logins by one user within `windowSeconds`.
 * I call such a group of logins a burst.
 */
export interface BurstRule {
  /** How many logins make a burst. */
  limit: number;
  /** The most seconds between the first and the last login of a burst. Inclusive. */
  windowSeconds: number;
}

/** The rule from the task: 3 logins within 10 minutes. */
export const DEFAULT_RULE: BurstRule = { limit: 3, windowSeconds: 600 };

export function assertValidRule(rule: BurstRule): void {
  if (!Number.isInteger(rule.limit) || rule.limit < 1) {
    throw new RangeError(`limit must be a whole number of at least 1, got ${rule.limit}`);
  }
  if (!Number.isFinite(rule.windowSeconds) || rule.windowSeconds < 0) {
    throw new RangeError(
      `windowSeconds must be a number of at least 0, got ${rule.windowSeconds}`,
    );
  }
}

/** A login time must be a real number of seconds: NaN would make every comparison false. */
export function assertLoginTime(at: number, where: string): void {
  if (typeof at !== 'number' || !Number.isFinite(at)) {
    throw new TypeError(`The login time ${where} must be a number of seconds, got ${at}`);
  }
}
