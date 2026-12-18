import { describe, expect, it } from 'vitest';
import { hasBurst } from '../src/hasBurst.js';
import { pickOne, randomInt, randomSortedTimes, seededRandom } from './helpers/random.js';
import { hasBurstSlowly } from './helpers/slowAnswers.js';

describe('hasBurst (Level 1): 3 logins within 600 seconds, sorted input', () => {
  it('is false with fewer than 3 logins', () => {
    expect(hasBurst([])).toBe(false);
    expect(hasBurst([100, 100])).toBe(false);
  });

  it('counts logins exactly 600 seconds apart, but not 601', () => {
    expect(hasBurst([0, 300, 600])).toBe(true);
    expect(hasBurst([0, 300, 601])).toBe(false);
  });

  it('counts logins in the same second', () => {
    expect(hasBurst([5, 5, 5])).toBe(true);
  });

  it('checks every group of 3 in a row', () => {
    expect(hasBurst([0, 100, 600, 1000])).toBe(true); // 0, 100, 600
    expect(hasBurst([0, 100, 700, 701])).toBe(false); // 0..700 and 100..701 are too wide
    expect(hasBurst([0, 700, 1000, 1300])).toBe(true); // 700, 1000, 1300
  });

  it('follows other rules', () => {
    expect(hasBurst([42], { limit: 1, windowSeconds: 600 })).toBe(true);
    expect(hasBurst([0, 601], { limit: 2, windowSeconds: 600 })).toBe(false);
    expect(hasBurst([7, 8, 8, 8], { limit: 3, windowSeconds: 0 })).toBe(true);
  });

  it('refuses unsorted times, times that are not numbers, and rules that make no sense', () => {
    expect(() => hasBurst([0, 700, 100])).toThrow('Login times must be sorted');
    expect(() => hasBurst([0, Number.NaN, 5])).toThrow('must be a number of seconds, got NaN');
    expect(() => hasBurst([1, 2, 3], { limit: 0, windowSeconds: 600 })).toThrow(
      'limit must be a whole number of at least 1',
    );
    expect(() => hasBurst([1, 2, 3], { limit: 3, windowSeconds: -1 })).toThrow(
      'windowSeconds must be a number of at least 0',
    );
  });

  it('agrees with comparing every login with every other, on 3,000 random lists', () => {
    const random = seededRandom(1);
    for (let round = 0; round < 3000; round++) {
      const times = randomSortedTimes(random, randomInt(random, 0, 12));
      const rule = { limit: randomInt(random, 1, 5), windowSeconds: pickOne(random, [0, 600]) };
      expect(hasBurst(times, rule), JSON.stringify({ times, rule })).toBe(
        hasBurstSlowly(times, rule),
      );
    }
  });

  it('handles a million logins', () => {
    // 301 s apart: any 2 in a row are within 600 s, but no 3 are.
    const times = Array.from({ length: 1_000_000 }, (_, i) => i * 301);
    expect(hasBurst(times)).toBe(false);
    times.push(times.at(-1)! + 1, times.at(-1)! + 2);
    expect(hasBurst(times)).toBe(true);
  });
});
