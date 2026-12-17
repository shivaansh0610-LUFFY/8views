import { describe, expect, it } from 'vitest';
import { findSuspiciousUsers, type Login } from '../src/findSuspiciousUsers.js';
import { randomInt, randomSortedTimes, seededRandom, shuffle } from './helpers/random.js';
import { hasBurstSlowly } from './helpers/slowAnswers.js';

const RULE = { limit: 3, windowSeconds: 600 };

function loginsOf(userId: string, times: number[]): Login[] {
  return times.map((at) => ({ userId, at }));
}

describe('findSuspiciousUsers (Level 2): many users, any order', () => {
  it('returns nobody for no logins', () => {
    expect(findSuspiciousUsers([])).toEqual([]);
  });

  it('finds a burst when the logins are out of order', () => {
    expect(findSuspiciousUsers(loginsOf('u', [600, 0, 300]))).toEqual(['u']);
  });

  it('sorts times as numbers, not as text', () => {
    // As text, "100" < "600" < "9". As numbers, 9, 100, 600 is a burst.
    expect(findSuspiciousUsers(loginsOf('u', [100, 600, 9]))).toEqual(['u']);
  });

  it('never combines the logins of different users', () => {
    const logins = [
      { userId: 'a', at: 0 },
      { userId: 'b', at: 1 },
      { userId: 'a', at: 2 },
      { userId: 'c', at: 3 },
      { userId: 'b', at: 4 },
    ];
    expect(findSuspiciousUsers(logins)).toEqual([]);
  });

  it('treats ids that only look alike as different users', () => {
    const logins = [
      ...loginsOf('alice', [0]),
      ...loginsOf('Alice', [1]),
      ...loginsOf('alice ', [2]),
      ...loginsOf('1', [3, 4]),
      ...loginsOf('01', [5]),
    ];
    expect(findSuspiciousUsers(logins)).toEqual([]);
  });

  it('handles user ids that are also names of object properties', () => {
    const logins = [
      ...loginsOf('__proto__', [0, 1, 2]),
      ...loginsOf('constructor', [0, 1, 2]),
      ...loginsOf('toString', [0]),
    ];
    expect(findSuspiciousUsers(logins)).toEqual(['__proto__', 'constructor']);
  });

  it('returns each user once, in the order users first appear', () => {
    const logins = [
      { userId: 'quiet', at: 0 },
      // "late" appears second; "early" appears third but has the earlier burst.
      { userId: 'late', at: 5000 },
      { userId: 'early', at: 10 },
      { userId: 'early', at: 20 },
      { userId: 'late', at: 5001 },
      { userId: 'early', at: 30 },
      { userId: 'late', at: 5002 },
      // A second burst for "early" does not list it twice.
      ...loginsOf('early', [9000, 9001, 9002]),
    ];
    expect(findSuspiciousUsers(logins)).toEqual(['late', 'early']);
  });

  it('keeps the 600-second boundary inclusive', () => {
    const logins = shuffle(seededRandom(2), [
      ...loginsOf('exactly-600', [1000, 1300, 1600]),
      ...loginsOf('601', [1000, 1300, 1601]),
    ]);
    expect(findSuspiciousUsers(logins)).toEqual(['exactly-600']);
  });

  it('follows another rule', () => {
    const logins = [...loginsOf('two-close', [0, 60]), ...loginsOf('two-apart', [0, 61])];
    expect(findSuspiciousUsers(logins, { limit: 2, windowSeconds: 60 })).toEqual(['two-close']);
  });

  it('does not change the list it is given', () => {
    const logins = loginsOf('u', [600, 0, 300]);
    const copy = structuredClone(logins);
    findSuspiciousUsers(logins);
    expect(logins).toEqual(copy);
  });

  it('refuses a login time that is not a number, naming the login', () => {
    const logins = [
      { userId: 'a', at: 1 },
      { userId: 'b', at: Number.NaN },
    ];
    expect(() => findSuspiciousUsers(logins)).toThrow(
      'The login time of login 1 must be a number of seconds, got NaN',
    );
  });

  it('agrees with checking each user by comparing every pair, on 1,000 random mixes', () => {
    const random = seededRandom(3);
    let found = 0;
    for (let round = 0; round < 1000; round++) {
      const users = Array.from({ length: randomInt(random, 1, 6) }, (_, i) => `user-${i}`);
      const timesByUser = new Map(
        users.map((userId) => [userId, randomSortedTimes(random, randomInt(random, 0, 8))]),
      );
      const logins = shuffle(
        random,
        [...timesByUser].flatMap(([userId, times]) => loginsOf(userId, times)),
      );

      const firstAppearance = [...new Set(logins.map((login) => login.userId))];
      const expected = firstAppearance.filter((userId) =>
        hasBurstSlowly(timesByUser.get(userId)!, RULE),
      );
      expect(findSuspiciousUsers(logins), JSON.stringify(logins)).toEqual(expected);
      found += expected.length;
    }
    expect(found).toBeGreaterThan(500);
  });

  it('finds the one suspicious user among a million logins in random order', () => {
    const random = seededRandom(4);
    const logins: Login[] = [];
    for (let user = 0; user < 100_000; user++) {
      // 10 logins each, 301 s apart: never 3 within 600 s.
      for (let i = 0; i < 10; i++) logins.push({ userId: `user-${user}`, at: i * 301 });
    }
    logins.push(...loginsOf('user-77777', [100, 200]));
    expect(findSuspiciousUsers(shuffle(random, logins))).toEqual(['user-77777']);
  });
});
