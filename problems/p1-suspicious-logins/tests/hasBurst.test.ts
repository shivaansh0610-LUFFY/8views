import { describe, expect, it } from 'vitest';
import { hasBurst } from '../src/hasBurst.js';
import { DEFAULT_RULE, type BurstRule } from '../src/rule.js';
import { pickOne, randomInt, randomSortedTimes, seededRandom } from './helpers/random.js';
import { hasBurstSlowly } from './helpers/slowAnswers.js';

describe('hasBurst (Level 1): 3 logins within 600 seconds, sorted input', () => {
  it('is false with fewer than 3 logins', () => {
    expect(hasBurst([])).toBe(false);
    expect(hasBurst([100])).toBe(false);
    expect(hasBurst([100, 100])).toBe(false);
  });

  it('counts logins exactly 600 seconds apart: the window is inclusive', () => {
    expect(hasBurst([0, 300, 600])).toBe(true);
  });

  it('is false when the 3 logins span 601 seconds', () => {
    expect(hasBurst([0, 300, 601])).toBe(false);
  });

  it('counts logins in the same second', () => {
    expect(hasBurst([5, 5, 5])).toBe(true);
  });

  it('finds a burst at the start, in the middle and at the end of a long list', () => {
    const spread = Array.from({ length: 50 }, (_, i) => 10_000 + i * 1000);
    expect(hasBurst([0, 1, 2, ...spread])).toBe(true);
    expect(hasBurst([...spread.slice(0, 25), 40_000, 40_001, 40_002, ...spread.slice(31)])).toBe(
      true,
    );
    const last = spread.at(-1)!;
    expect(hasBurst([...spread, last + 1, last + 2])).toBe(true);
  });

  it('is false when every 2 logins in a row are close but no 3 are', () => {
    // 301 s apart: any 2 in a row are within 600 s, any 3 span 602 s.
    const times = Array.from({ length: 1000 }, (_, i) => i * 301);
    expect(hasBurst(times)).toBe(false);
  });

  it('checks every group of 3 in a row, not only some of them', () => {
    expect(hasBurst([0, 100, 600, 1000])).toBe(true); // 0, 100, 600
    expect(hasBurst([0, 100, 700, 701])).toBe(false); // 0..700 and 100..701 are too wide
    expect(hasBurst([0, 700, 1000, 1300])).toBe(true); // 700, 1000, 1300
  });

  it('works with negative and fractional times', () => {
    expect(hasBurst([-10, -5, 590])).toBe(true);
    expect(hasBurst([0, 0.5, 600.5])).toBe(false);
    expect(hasBurst([0.25, 0.5, 600.25])).toBe(true);
  });

  it('refuses unsorted times instead of giving a wrong answer', () => {
    expect(() => hasBurst([0, 700, 100])).toThrow(
      'Login times must be sorted, earliest first: 100 at position 2 comes after 700',
    );
  });

  it('refuses times that are not numbers of seconds', () => {
    expect(() => hasBurst([0, Number.NaN, 5])).toThrow(
      'The login time at position 1 must be a number of seconds, got NaN',
    );
    expect(() => hasBurst([0, Number.POSITIVE_INFINITY])).toThrow('must be a number of seconds');
  });

  it('follows other rules: limit 1, limit 2 and a window of 0 seconds', () => {
    expect(hasBurst([], { limit: 1, windowSeconds: 600 })).toBe(false);
    expect(hasBurst([42], { limit: 1, windowSeconds: 600 })).toBe(true);
    expect(hasBurst([0, 600], { limit: 2, windowSeconds: 600 })).toBe(true);
    expect(hasBurst([0, 601], { limit: 2, windowSeconds: 600 })).toBe(false);
    expect(hasBurst([7, 7, 8], { limit: 3, windowSeconds: 0 })).toBe(false);
    expect(hasBurst([7, 8, 8, 8], { limit: 3, windowSeconds: 0 })).toBe(true);
  });

  it('does not let a caller change the default rule for everyone else', () => {
    expect(() => {
      (DEFAULT_RULE as BurstRule).limit = 2;
    }).toThrow(TypeError);
    expect(hasBurst([0, 1])).toBe(false);
  });

  it('refuses rules that make no sense', () => {
    for (const limit of [0, -1, 2.5, Number.NaN]) {
      expect(() => hasBurst([1, 2, 3], { limit, windowSeconds: 600 })).toThrow(
        'limit must be a whole number of at least 1',
      );
    }
    for (const windowSeconds of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => hasBurst([1, 2, 3], { limit: 3, windowSeconds })).toThrow(
        'windowSeconds must be a number of at least 0',
      );
    }
  });

  it('agrees with comparing every login with every other, on 3,000 random lists', () => {
    const random = seededRandom(1);
    let bursts = 0;
    for (let round = 0; round < 3000; round++) {
      const times = randomSortedTimes(random, randomInt(random, 0, 12));
      const rule = {
        limit: randomInt(random, 1, 5),
        windowSeconds: pickOne(random, [0, 300, 600]),
      };
      const expected = hasBurstSlowly(times, rule);
      expect(hasBurst(times, rule), JSON.stringify({ times, rule })).toBe(expected);
      if (expected) bursts++;
    }
    // Both answers must be common, or the comparison proves little.
    expect(bursts).toBeGreaterThan(1000);
    expect(bursts).toBeLessThan(2000);
  });

  it('handles a million logins', () => {
    const times = Array.from({ length: 1_000_000 }, (_, i) => i * 301);
    expect(hasBurst(times)).toBe(false);
    const last = times.at(-1)!;
    times.push(last + 1, last + 2);
    expect(hasBurst(times)).toBe(true);
  });
});
