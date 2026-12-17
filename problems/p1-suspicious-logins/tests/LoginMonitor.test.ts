import { describe, expect, it } from 'vitest';
import { findSuspiciousUsers } from '../src/findSuspiciousUsers.js';
import { LoginMonitor, type LoginVerdict } from '../src/LoginMonitor.js';
import { DEFAULT_RULE } from '../src/rule.js';
import {
  pickOne,
  randomInt,
  randomStream,
  seededRandom,
  withLateLogins,
} from './helpers/random.js';
import { countedAtLatestTime, verdictsSlowly } from './helpers/slowAnswers.js';

function recordAll(monitor: LoginMonitor, userId: string, times: number[]): LoginVerdict[] {
  return times.map((at) => monitor.record(userId, at));
}

describe('LoginMonitor (Level 3): one login at a time', () => {
  it('says under, then crossed on the 3rd login within 600 s, then still-over', () => {
    expect(recordAll(new LoginMonitor(), 'u', [0, 100, 200, 300])).toEqual([
      'under',
      'under',
      'crossed',
      'still-over',
    ]);
  });

  it('keeps the window inclusive: 600 s apart crosses, 601 s does not', () => {
    expect(recordAll(new LoginMonitor(), 'u', [0, 300, 600])).toEqual([
      'under',
      'under',
      'crossed',
    ]);
    expect(recordAll(new LoginMonitor(), 'u', [0, 300, 601])).toEqual(['under', 'under', 'under']);
  });

  it('goes back to under once the window has passed, and can cross again', () => {
    expect(recordAll(new LoginMonitor(), 'u', [0, 10, 20, 30, 1000, 1010, 1020])).toEqual([
      'under',
      'under',
      'crossed',
      'still-over',
      'under',
      'under',
      'crossed',
    ]);
  });

  it('reports a new crossing when the user had dropped below the limit in between', () => {
    // At 601 the login at 0 leaves the window and the user has 2. The login at 700 makes 3
    // again (100, 200, 700): a new crossing, not a continuation.
    expect(recordAll(new LoginMonitor(), 'u', [0, 100, 200, 700])).toEqual([
      'under',
      'under',
      'crossed',
      'crossed',
    ]);
  });

  it('counts logins in the same second', () => {
    expect(recordAll(new LoginMonitor(), 'u', [5, 5, 5, 5])).toEqual([
      'under',
      'under',
      'crossed',
      'still-over',
    ]);
  });

  it('keeps users apart', () => {
    const monitor = new LoginMonitor();
    const verdicts = [0, 1, 2].flatMap((at) => [
      monitor.record('a', at),
      monitor.record('b', at),
      monitor.record('c', at),
    ]);
    expect(verdicts.slice(0, 6)).toEqual(Array(6).fill('under'));
    expect(verdicts.slice(6)).toEqual(['crossed', 'crossed', 'crossed']);
  });

  it('follows a configured limit and window', () => {
    const fiveInAMinute = new LoginMonitor({ limit: 5, windowSeconds: 60 });
    expect(recordAll(fiveInAMinute, 'u', [0, 10, 20, 30, 40, 61, 62])).toEqual([
      'under',
      'under',
      'under',
      'under',
      'crossed',
      'crossed', // the window 1..61 no longer holds 0: 4 logins before this one, then 5
      'still-over', // the window 2..62 holds 10, 20, 30, 40, 61 and 62: 6
    ]);
    const everyLogin = new LoginMonitor({ limit: 1, windowSeconds: 600 });
    expect(recordAll(everyLogin, 'u', [0, 100, 1000])).toEqual([
      'crossed',
      'still-over',
      'crossed',
    ]);
  });

  it('keeps its own copy of the rule', () => {
    const rule = { limit: 3, windowSeconds: 600 };
    const monitor = new LoginMonitor(rule);
    rule.limit = 100;
    expect(monitor.rule).toEqual(DEFAULT_RULE);
    expect(recordAll(monitor, 'u', [0, 1, 2])).toEqual(['under', 'under', 'crossed']);
  });

  it('refuses a rule that makes no sense, and a time that is not a number', () => {
    expect(() => new LoginMonitor({ limit: 0, windowSeconds: 600 })).toThrow(
      'limit must be a whole number of at least 1',
    );
    expect(() => new LoginMonitor().record('u', Number.NaN)).toThrow(
      'The login time for user u must be a number of seconds, got NaN',
    );
  });

  it("counts a login that arrives late at the user's latest time", () => {
    const monitor = new LoginMonitor();
    expect(monitor.record('u', 1000)).toBe('under');
    expect(monitor.record('u', 998)).toBe('under'); // arrived after 1000: counted at 1000
    // 1000, 1000, 1599 is within 600 s. The real times 998, 1000, 1599 span 601 s: the
    // answer is off by the 2 seconds the login was late, and no more.
    expect(monitor.record('u', 1599)).toBe('crossed');
  });

  it('does not forget a user whose login arrives up to 60 s late', () => {
    const monitor = new LoginMonitor();
    recordAll(monitor, 'u', [598, 599]);
    monitor.record('other', 1200); // another user moves time on first
    // 598, 599 and 1198 are within 600 s. This login arrives 2 s late.
    expect(monitor.record('u', 1198)).toBe('crossed');
  });

  it('can miss a burst when a login arrives more than 60 s late', () => {
    const monitor = new LoginMonitor();
    recordAll(monitor, 'u', [598, 599]);
    monitor.record('other', 2000);
    // 598, 599 and 1198 are a burst, but this login is 802 s late: "u" was forgotten.
    // The Level 2 check over the stored log would still find it.
    expect(monitor.record('u', 1198)).toBe('under');
  });

  it('still counts a login from exactly 600 s ago after other users have moved time on', () => {
    const monitor = new LoginMonitor();
    monitor.record('edge', 600);
    for (let at = 600; at <= 1200; at += 10) monitor.record(`other-${at}`, at);
    expect(recordAll(monitor, 'edge', [1200, 1200])).toEqual(['under', 'crossed']);
  });

  it('forgets a user once their generation is two generations old', () => {
    // Generations are 660 s (the window plus 60 s for late logins): 0 to 659, 660 to
    // 1319, 1320 to 1979.
    const monitor = new LoginMonitor();
    monitor.record('old', 0);
    monitor.record('recent', 1319);
    expect(monitor.rememberedUsers).toBe(2); // "old" is in the previous generation
    monitor.record('recent', 1320);
    expect(monitor.rememberedUsers).toBe(1); // "old" is two generations back: forgotten
    // Its login at 0 would not have counted for any login from now on anyway.
    expect(recordAll(monitor, 'old', [1320, 1320])).toEqual(['under', 'under']);
  });

  it('forgets everyone at once after a gap longer than a window', () => {
    const monitor = new LoginMonitor();
    monitor.record('a', 0);
    monitor.record('b', 700);
    monitor.record('c', 5000);
    expect(monitor.rememberedUsers).toBe(1);
  });

  it('still forgets users when the window is 0 seconds', () => {
    const monitor = new LoginMonitor({ limit: 2, windowSeconds: 0 });
    expect(recordAll(monitor, 'a', [5, 5, 6])).toEqual(['under', 'crossed', 'under']);
    monitor.record('b', 200); // generations of 60 s: "a" is three generations back
    expect(monitor.rememberedUsers).toBe(1);
  });

  it('keeps a user who logs in all the time, while others come and go', () => {
    const monitor = new LoginMonitor();
    for (let at = 0; at < 100_000; at += 10) {
      monitor.record('regular', at); // back every 10 s, from the very start
      monitor.record(`visitor-${at}`, at); // each visitor comes once
    }
    expect(monitor.record('regular', 100_000)).toBe('still-over');
    // At least "regular" and the 61 visitors of the last 600 s (99,390 to 99,990); at most
    // "regular" and the 133 visitors of the last two generations (2 × 660 s = 1,320 s).
    expect(monitor.rememberedUsers).toBeGreaterThanOrEqual(62);
    expect(monitor.rememberedUsers).toBeLessThanOrEqual(134);
  });

  it('gives the answer found by counting by hand, for every login of 1,000 random streams', () => {
    const random = seededRandom(5);
    const seen = new Set<LoginVerdict>();
    for (let round = 0; round < 1000; round++) {
      const rule = { limit: randomInt(random, 1, 4), windowSeconds: pickOne(random, [0, 600]) };
      const stream = randomStream(random, randomInt(random, 1, 4), randomInt(random, 0, 30));
      const monitor = new LoginMonitor(rule);
      const verdicts = stream.map(({ userId, at }) => monitor.record(userId, at));
      expect(verdicts, JSON.stringify({ rule, stream })).toEqual(verdictsSlowly(stream, rule));
      verdicts.forEach((verdict) => seen.add(verdict));
    }
    expect([...seen].sort()).toEqual(['crossed', 'still-over', 'under']);
  });

  it('with logins up to 60 s late, gives the answer found by counting by hand at the latest time', () => {
    const random = seededRandom(8);
    for (let round = 0; round < 1000; round++) {
      const rule = { limit: randomInt(random, 1, 4), windowSeconds: pickOne(random, [0, 600]) };
      const inOrder = randomStream(random, randomInt(random, 1, 4), randomInt(random, 0, 30));
      const stream = withLateLogins(random, inOrder, 60);
      const monitor = new LoginMonitor(rule);
      const verdicts = stream.map(({ userId, at }) => monitor.record(userId, at));
      expect(verdicts, JSON.stringify({ rule, stream })).toEqual(
        verdictsSlowly(countedAtLatestTime(stream), rule),
      );
    }
  });

  it('flags exactly the users that Level 2 finds in the same logins', () => {
    const random = seededRandom(6);
    for (let round = 0; round < 300; round++) {
      const stream = randomStream(random, randomInt(random, 1, 8), randomInt(random, 0, 60));
      const monitor = new LoginMonitor();
      const crossed = new Set(
        stream
          .filter(({ userId, at }) => monitor.record(userId, at) === 'crossed')
          .map((l) => l.userId),
      );
      expect([...crossed].sort()).toEqual(findSuspiciousUsers(stream).sort());
    }
  });

  it('keeps only recent users after 2 million logins', () => {
    const monitor = new LoginMonitor();
    let crossings = 0;
    // One login a second. Each user logs in 5 times in a row, then never again.
    for (let at = 0; at < 2_000_000; at++) {
      if (monitor.record(`user-${Math.floor(at / 5)}`, at) === 'crossed') crossings++;
    }
    expect(crossings).toBe(400_000);
    // At least the 121 users who logged in within the last 600 s (from 1,999,399), at most
    // the 265 of the last two generations (1,320 s). Without forgetting, all 400,000 would
    // be kept.
    expect(monitor.rememberedUsers).toBeGreaterThanOrEqual(121);
    expect(monitor.rememberedUsers).toBeLessThanOrEqual(265);
  });
});
