import {
  assertLoginTime,
  assertValidRule,
  DEFAULT_RULE,
  LATE_LOGIN_MARGIN_SECONDS,
  type BurstRule,
} from './rule.js';

/**
 * Where one login leaves its user, counting the logins in the `windowSeconds` up to and
 * including it:
 * - `under`: fewer than `limit`.
 * - `crossed`: exactly `limit`. This login is the one that reached the limit.
 * - `still-over`: more than `limit`. The user was already at the limit before it.
 *
 * The app would treat both `crossed` and `still-over` as suspicious (for example, ask for
 * a second factor), but alert a person only on `crossed`, once per burst.
 */
export type LoginVerdict = 'under' | 'crossed' | 'still-over';

export function verdictFor(loginsInWindow: number, limit: number): LoginVerdict {
  if (loginsInWindow < limit) return 'under';
  return loginsInWindow === limit ? 'crossed' : 'still-over';
}

const SUSPICION: Record<LoginVerdict, number> = { under: 0, crossed: 1, 'still-over': 2 };

/** The more suspicious of two answers about the same login. */
export function moreSuspicious(a: LoginVerdict, b: LoginVerdict): LoginVerdict {
  return SUSPICION[a] >= SUSPICION[b] ? a : b;
}

/**
 * Level 3. Checks logins one at a time, as they happen.
 *
 * Each call costs O(limit), however many logins came before: only each user's last
 * `limit` login times are kept. Memory is O(limit) for each user who logged in within the
 * last two generations (2 × (window + 60 s)); users who have been away longer are forgotten.
 */
export class LoginMonitor {
  readonly rule: Readonly<BurstRule>;

  /**
   * Users are forgotten a generation at a time. A generation is the window plus the
   * margin for late logins (so it is never 0 s long, even for a window of 0).
   */
  private readonly generationSeconds: number;
  private currentGeneration = Number.NEGATIVE_INFINITY;

  /**
   * For each user, the times of their last `limit` logins, oldest first. Older logins
   * cannot change any answer: a burst needs only `limit` logins, and the newest ones are
   * the closest to every future login.
   *
   * `current` holds the users whose latest login is in the current generation, and
   * `previous` those whose latest login is in the generation before. Anyone older has
   * been away for more than a whole window and is forgotten.
   */
  private current = new Map<string, number[]>();
  private previous = new Map<string, number[]>();

  /** The latest login time seen so far, of any user. */
  private latestTime = Number.NEGATIVE_INFINITY;

  constructor(rule: BurstRule = DEFAULT_RULE) {
    assertValidRule(rule);
    // A copy, so that changing the caller's object later cannot change this monitor.
    this.rule = Object.freeze({ ...rule });
    this.generationSeconds = rule.windowSeconds + LATE_LOGIN_MARGIN_SECONDS;
  }

  record(userId: string, at: number): LoginVerdict {
    assertLoginTime(at, `for user ${userId}`);
    this.moveTimeForward(at);
    const recentTimes = this.takeRecentTimes(userId);

    // A login can arrive after a later login of the same user (for example, from a
    // server whose clock is slightly behind). It is counted at that later time, so the
    // kept times stay sorted. The answer is then off by at most how late it arrived.
    const time = Math.max(at, recentTimes.at(-1) ?? at);
    const earlierInWindow = countFromEnd(recentTimes, time - this.rule.windowSeconds);

    recentTimes.push(time);
    if (recentTimes.length > this.rule.limit) recentTimes.shift();
    this.current.set(userId, recentTimes);

    return verdictFor(earlierInWindow + 1, this.rule.limit);
  }

  /** How many users are kept in memory right now. */
  get rememberedUsers(): number {
    return this.current.size + this.previous.size;
  }

  /**
   * Starts a new generation when the latest time reaches one, and forgets the users of
   * the generation before last by dropping its whole Map: nothing is looped over.
   *
   * That is safe for logins up to LATE_LOGIN_MARGIN_SECONDS late. A forgotten user's
   * latest login is before the start of the previous generation, and every later login
   * is at most the margin before the start of the current one. So they are more than
   * `generationSeconds` minus the margin, which is the window, apart: the forgotten
   * user's times could never count again.
   */
  private moveTimeForward(at: number): void {
    this.latestTime = Math.max(this.latestTime, at);
    const generation = Math.floor(this.latestTime / this.generationSeconds);
    if (generation === this.currentGeneration) return;

    // After a gap of more than one generation, the current users are too old as well.
    this.previous = generation === this.currentGeneration + 1 ? this.current : new Map();
    this.current = new Map();
    this.currentGeneration = generation;
  }

  /** The user's kept times, moved out of the previous generation if they are there. */
  private takeRecentTimes(userId: string): number[] {
    const inCurrent = this.current.get(userId);
    if (inCurrent) return inCurrent;
    const inPrevious = this.previous.get(userId);
    if (!inPrevious) return [];
    this.previous.delete(userId);
    return inPrevious;
  }
}

/** How many of the sorted `times`, counted from the end, are at `cutoff` or later. */
function countFromEnd(times: readonly number[], cutoff: number): number {
  let count = 0;
  for (let i = times.length - 1; i >= 0 && times[i]! >= cutoff; i--) count++;
  return count;
}
