import { describe, expect, it } from 'vitest';
import { findSuspiciousUsers } from '../src/findSuspiciousUsers.js';
import { LoginMonitor } from '../src/LoginMonitor.js';
import { pickOne, randomInt, randomStream, seededRandom } from './helpers/random.js';
import { crossedSlowly } from './helpers/slowAnswers.js';

function recordAll(monitor: LoginMonitor, userId: string, times: number[]): boolean[] {
  return times.map((at) => monitor.record(userId, at));
}

describe('LoginMonitor (Level 3): one login at a time', () => {
  it('is true on the 3rd login within 600 s, and false for the 4th in the same burst', () => {
    expect(recordAll(new LoginMonitor(), 'u', [0, 100, 200, 300])).toEqual([
      false,
      false,
      true,
      false,
    ]);
  });

  it('counts logins exactly 600 s apart, but not 601', () => {
    expect(recordAll(new LoginMonitor(), 'u', [0, 300, 600])).toEqual([false, false, true]);
    expect(recordAll(new LoginMonitor(), 'u', [0, 300, 601])).toEqual([false, false, false]);
  });

  it('crosses again once the user has dropped below the limit', () => {
    // At 700 the login at 0 has left the window: 100, 200, 700 is a new burst.
    expect(recordAll(new LoginMonitor(), 'u', [0, 100, 200, 700])).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  it('keeps users apart', () => {
    const monitor = new LoginMonitor();
    expect(recordAll(monitor, 'a', [0, 1])).toEqual([false, false]);
    expect(monitor.record('b', 2)).toBe(false);
    expect(monitor.record('a', 3)).toBe(true);
  });

  it('follows a configured limit and window', () => {
    const fiveInAMinute = new LoginMonitor({ limit: 5, windowSeconds: 60 });
    expect(recordAll(fiveInAMinute, 'u', [0, 10, 20, 30, 40, 61])).toEqual([
      false,
      false,
      false,
      false,
      true,
      true, // the window 1..61 no longer holds 0, so 61 makes exactly 5 again
    ]);
    const everyLogin = new LoginMonitor({ limit: 1, windowSeconds: 600 });
    expect(recordAll(everyLogin, 'u', [0, 100, 1000])).toEqual([true, false, true]);
  });

  it('refuses a rule that makes no sense, and a time that is not a number', () => {
    expect(() => new LoginMonitor({ limit: 0, windowSeconds: 600 })).toThrow(
      'limit must be a whole number of at least 1',
    );
    expect(() => new LoginMonitor().record('u', Number.NaN)).toThrow(
      'The login time for user u must be a number of seconds, got NaN',
    );
  });

  it('gives the answer found by counting by hand, for every login of 1,000 random streams', () => {
    const random = seededRandom(5);
    for (let round = 0; round < 1000; round++) {
      const rule = { limit: randomInt(random, 1, 4), windowSeconds: pickOne(random, [0, 600]) };
      const stream = randomStream(random, randomInt(random, 1, 4), randomInt(random, 0, 30));
      const monitor = new LoginMonitor(rule);
      const answers = stream.map(({ userId, at }) => monitor.record(userId, at));
      expect(answers, JSON.stringify({ rule, stream })).toEqual(crossedSlowly(stream, rule));
    }
  });

  it('flags exactly the users that Level 2 finds in the same logins', () => {
    const random = seededRandom(6);
    for (let round = 0; round < 300; round++) {
      const stream = randomStream(random, randomInt(random, 1, 8), randomInt(random, 0, 60));
      const monitor = new LoginMonitor();
      const flagged = new Set(
        stream.filter(({ userId, at }) => monitor.record(userId, at)).map((l) => l.userId),
      );
      expect([...flagged].sort()).toEqual(findSuspiciousUsers(stream).sort());
    }
  });

  it('stays fast after 2 million logins', () => {
    const monitor = new LoginMonitor();
    let crossings = 0;
    // One login a second. Each user logs in 5 times in a row: one burst each.
    for (let at = 0; at < 2_000_000; at++) {
      if (monitor.record(`user-${Math.floor(at / 5)}`, at)) crossings++;
    }
    expect(crossings).toBe(400_000);
  });
});
