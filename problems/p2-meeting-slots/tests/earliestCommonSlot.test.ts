import { describe, expect, it } from 'vitest';
import { earliestCommonSlot } from '../src/earliestCommonSlot.js';
import { WORKING_DAY, type Interval } from '../src/interval.js';
import { block, pickOne, randomInt, randomPeople, seededRandom } from './helpers/random.js';
import { earliestCommonSlotSlowly } from './helpers/slowAnswers.js';

describe('earliestCommonSlot (Level 2): everyone free for d minutes', () => {
  it('finds the earliest time when everyone is free', () => {
    const alice = [block('09:00', '10:00'), block('13:00', '14:00')];
    const bob = [block('10:00', '11:30'), block('15:00', '16:00')];
    expect(earliestCommonSlot([alice, bob], 60)).toEqual(block('11:30', '12:30'));
    expect(earliestCommonSlot([alice, bob], 90)).toEqual(block('11:30', '13:00'));
    expect(earliestCommonSlot([alice, bob], 91)).toEqual(block('16:00', '17:31'));
  });

  it('starts at 09:00 when nobody is busy then', () => {
    expect(earliestCommonSlot([[block('12:00', '13:00')], []], 30)).toEqual(
      block('09:00', '09:30'),
    );
  });

  it('fits a meeting into a gap exactly as long as it, but not one a minute shorter', () => {
    const busy = [[block('09:00', '10:00')], [block('10:45', '18:00')]];
    expect(earliestCommonSlot(busy, 45)).toEqual(block('10:00', '10:45'));
    expect(earliestCommonSlot(busy, 46)).toBeNull();
  });

  it('uses the end of the day: a slot can end exactly at 18:00, not after', () => {
    const busy = [[block('09:00', '17:00')]];
    expect(earliestCommonSlot(busy, 60)).toEqual(block('17:00', '18:00'));
    expect(earliestCommonSlot(busy, 61)).toBeNull();
  });

  it('skips a gap that is too short and takes the next one that fits', () => {
    const busy = [
      [block('09:00', '09:50'), block('10:10', '11:00')], // 20 minutes free at 09:50
      [block('11:30', '12:00')],
    ];
    expect(earliestCommonSlot(busy, 20)).toEqual(block('09:50', '10:10'));
    expect(earliestCommonSlot(busy, 21)).toEqual(block('11:00', '11:21'));
    expect(earliestCommonSlot(busy, 31)).toEqual(block('12:00', '12:31'));
  });

  it('needs everyone free at the same time, not just each person free for long enough', () => {
    // Alice is free 10:00-11:00 and Bob 10:30-11:30: both have an hour, but only 30
    // minutes of it together.
    const alice = [block('09:00', '10:00'), block('11:00', '18:00')];
    const bob = [block('09:00', '10:30'), block('11:30', '18:00')];
    expect(earliestCommonSlot([alice, bob], 30)).toEqual(block('10:30', '11:00'));
    expect(earliestCommonSlot([alice, bob], 31)).toBeNull();
  });

  it('lets one meeting start when another ends: touching meetings leave no gap', () => {
    const busy = [[block('09:00', '10:00')], [block('10:00', '11:00')]];
    expect(earliestCommonSlot(busy, 1)).toEqual(block('11:00', '11:01'));
  });

  it('works with the whole working day, and says there is no slot longer than it', () => {
    expect(earliestCommonSlot([[]], 540)).toEqual(block('09:00', '18:00'));
    expect(earliestCommonSlot([[]], 541)).toBeNull();
    expect(earliestCommonSlot([[]], 100_000)).toBeNull();
  });

  it('returns null when there is no slot at all', () => {
    expect(earliestCommonSlot([[block('09:00', '18:00')], []], 1)).toBeNull();
    const halves = [[block('09:00', '13:30')], [block('13:30', '18:00')]];
    expect(earliestCommonSlot(halves, 1)).toBeNull();
  });

  it('accepts busy times in any order, overlapping, or outside working hours', () => {
    const alice = [block('15:00', '16:00'), block('08:00', '09:30'), block('09:15', '10:00')];
    const bob = [block('19:00', '20:00'), block('10:00', '10:30'), block('07:00', '08:00')];
    expect(earliestCommonSlot([alice, bob], 60)).toEqual(block('10:30', '11:30'));
  });

  it('ignores a person with no busy times', () => {
    const busy = [[block('09:00', '12:00')], [], []];
    expect(earliestCommonSlot(busy, 60)).toEqual(block('12:00', '13:00'));
  });

  it("does not change the caller's lists", () => {
    const people = [[block('15:00', '16:00'), block('09:00', '10:00')], [block('12:00', '13:00')]];
    const copy = structuredClone(people);
    earliestCommonSlot(people, 30);
    expect(people).toEqual(copy);
  });

  it('works with another working day', () => {
    const allDay = block('00:00', '24:00');
    expect(earliestCommonSlot([[block('00:00', '07:00')]], 60, allDay)).toEqual(
      block('07:00', '08:00'),
    );
  });

  it('refuses an empty list of people, and says which busy block is wrong', () => {
    expect(() => earliestCommonSlot([], 30)).toThrow(
      "people must be a list with at least one person's busy times, got an empty list",
    );
    expect(() =>
      earliestCommonSlot([[], [block('10:00', '11:00'), { start: 700, end: 600 }]], 30),
    ).toThrow('people[1][1] ends before it starts: start 700, end 600');
    expect(() => earliestCommonSlot([[], 'busy' as unknown as Interval[]], 30)).toThrow(
      'people[1] must be an array of busy blocks',
    );
  });

  it('refuses a meeting length that is not a whole number of minutes, at least 1', () => {
    for (const minutes of [0, -30, 1.5, NaN, Infinity]) {
      expect(() => earliestCommonSlot([[]], minutes)).toThrow(
        `The meeting length must be a whole number of minutes, at least 1, got ${minutes}`,
      );
    }
  });

  it('gives the same answer as trying every start minute, for 3,000 random groups', () => {
    const random = seededRandom(1712);
    const lengths = [1, 15, 30, 45, 60, 90, 120, 240, 540, 541];
    let found = 0;
    for (let round = 0; round < 3000; round++) {
      const people = randomPeople(random, randomInt(random, 1, 6), 8);
      const minutes = random() < 0.8 ? pickOne(random, lengths) : randomInt(random, 1, 600);
      const slot = earliestCommonSlot(people, minutes);
      expect(slot, JSON.stringify({ people, minutes })).toEqual(
        earliestCommonSlotSlowly(people, minutes, WORKING_DAY),
      );
      if (slot) found++;
    }
    // Agreeing would prove little if almost every group had a slot, or almost none.
    expect(found).toBeGreaterThan(1000);
    expect(found).toBeLessThan(2500);
  });

  it('handles 500 people with 30 busy blocks each', () => {
    const random = seededRandom(500);
    // Everyone is busy at random 15-minute steps between 09:00 and 15:00, so a 60-minute
    // slot only exists from 15:00. One person's last meeting ends at 15:20.
    const people = Array.from({ length: 500 }, () =>
      Array.from({ length: 30 }, () => {
        const start = 540 + 15 * randomInt(random, 0, 23);
        return { start, end: start + 15 };
      }),
    );
    people[123]![7] = block('15:05', '15:20');
    expect(earliestCommonSlot(people, 60)).toEqual(
      earliestCommonSlotSlowly(people, 60, WORKING_DAY),
    );
    expect(earliestCommonSlot(people, 60)).toEqual(block('15:20', '16:20'));
  });
});
