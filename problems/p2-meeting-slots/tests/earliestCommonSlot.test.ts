import { describe, expect, it } from 'vitest';
import { earliestCommonSlot } from '../src/earliestCommonSlot.js';
import type { Interval } from '../src/interval.js';
import { block, pickOne, randomInt, randomPeople, seededRandom } from './helpers/random.js';
import { earliestCommonSlotSlowly } from './helpers/slowAnswers.js';

describe('earliestCommonSlot (Level 2): everyone free for d minutes', () => {
  it('finds the earliest time when everyone is free', () => {
    const alice = [block('09:00', '10:00'), block('13:00', '14:00')];
    const bob = [block('10:00', '11:30'), block('15:00', '16:00')];
    expect(earliestCommonSlot([alice, bob], 60)).toEqual(block('11:30', '12:30'));
    expect(earliestCommonSlot([alice, bob], 91)).toEqual(block('16:00', '17:31'));
  });

  it('fits a meeting into a gap exactly as long as it, but not one a minute shorter', () => {
    const busy = [[block('09:00', '10:00')], [block('10:45', '18:00')]];
    expect(earliestCommonSlot(busy, 45)).toEqual(block('10:00', '10:45'));
    expect(earliestCommonSlot(busy, 46)).toBeNull();
  });

  it('needs everyone free at the same time, not just each person free for long enough', () => {
    // Alice is free 10:00-11:00 and Bob 10:30-11:30: only 30 minutes together.
    const alice = [block('09:00', '10:00'), block('11:00', '18:00')];
    const bob = [block('09:00', '10:30'), block('11:30', '18:00')];
    expect(earliestCommonSlot([alice, bob], 30)).toEqual(block('10:30', '11:00'));
    expect(earliestCommonSlot([alice, bob], 31)).toBeNull();
  });

  it('can end exactly at 18:00, and says there is no slot longer than the day', () => {
    expect(earliestCommonSlot([[block('09:00', '17:00')]], 60)).toEqual(block('17:00', '18:00'));
    expect(earliestCommonSlot([[]], 540)).toEqual(block('09:00', '18:00'));
    expect(earliestCommonSlot([[]], 541)).toBeNull();
  });

  it('returns null when people are busy at different times that cover the whole day', () => {
    const halves = [[block('09:00', '13:30')], [block('13:30', '18:00')]];
    expect(earliestCommonSlot(halves, 1)).toBeNull();
  });

  it('refuses no people, a wrong busy block, and a wrong meeting length', () => {
    expect(() => earliestCommonSlot([], 30)).toThrow(
      'people must be a list with at least one person',
    );
    expect(() => earliestCommonSlot([[], [{ start: 700, end: 600 }]], 30)).toThrow(
      /^people\[1\]\[0\] must be whole minutes/,
    );
    for (const minutes of [0, -30, 1.5, NaN]) {
      expect(() => earliestCommonSlot([[]], minutes)).toThrow(
        'The meeting length must be a whole number of minutes',
      );
    }
  });

  it('gives the same answer as trying every start minute, for 3,000 random groups', () => {
    const random = seededRandom(1712);
    for (let round = 0; round < 3000; round++) {
      const people = randomPeople(random, randomInt(random, 1, 6), 8);
      const minutes = pickOne(random, [1, 15, 30, 60, 90, 240, 540, 541]);
      expect(earliestCommonSlot(people, minutes), JSON.stringify({ people, minutes })).toEqual(
        earliestCommonSlotSlowly(people, minutes),
      );
    }
  });

  it('handles 500 people with 30 busy blocks each', () => {
    // Everyone is busy at random 15-minute steps between 09:00 and 15:00, so a 60-minute
    // slot only exists from 15:00. One person's last meeting ends at 15:20.
    const random = seededRandom(500);
    const people: Interval[][] = Array.from({ length: 500 }, () =>
      Array.from({ length: 30 }, () => {
        const start = 540 + 15 * randomInt(random, 0, 23);
        return { start, end: start + 15 };
      }),
    );
    people[123]![7] = block('15:05', '15:20');
    expect(earliestCommonSlot(people, 60)).toEqual(block('15:20', '16:20'));
  });
});
