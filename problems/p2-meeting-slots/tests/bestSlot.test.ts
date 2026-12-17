import { describe, expect, it } from 'vitest';
import { bestSlot, mostPeopleFree } from '../src/bestSlot.js';
import { earliestCommonSlot } from '../src/earliestCommonSlot.js';
import { freeWithin } from '../src/freeBlocks.js';
import { WORKING_DAY, type Interval } from '../src/interval.js';
import { block, pickOne, randomInt, randomPeople, seededRandom } from './helpers/random.js';
import { bestSlotSlowly } from './helpers/slowAnswers.js';

const allDay = block('09:00', '18:00');

describe('bestSlot (Level 3): the slot where the most people are free', () => {
  it('gives the same slot as Level 2 when everyone can come', () => {
    const alice = [block('09:00', '10:00'), block('13:00', '14:00')];
    const bob = [block('10:00', '11:30'), block('15:00', '16:00')];
    expect(bestSlot([alice, bob], 60)).toEqual({
      ...block('11:30', '12:30'),
      canAttend: [0, 1],
      cannotAttend: [],
    });
  });

  it('when no slot fits everyone, returns the one with the most people and says who', () => {
    const busyAllDay = [allDay];
    const busyMorning = [block('09:00', '14:00')];
    expect(bestSlot([busyMorning, busyAllDay, busyMorning], 60)).toEqual({
      ...block('14:00', '15:00'),
      canAttend: [0, 2],
      cannotAttend: [1],
    });
  });

  it('prefers a later slot with more people over an earlier one with fewer', () => {
    const people = [
      [block('11:00', '18:00')], // free 09:00-11:00
      [block('09:00', '15:00')], // free 15:00-18:00
      [block('09:00', '15:00')], // free 15:00-18:00
    ];
    expect(bestSlot(people, 30)).toMatchObject({ ...block('15:00', '15:30'), canAttend: [1, 2] });
  });

  it('takes the earliest slot when several have the same number of people', () => {
    const people = [
      [block('10:00', '18:00')], // free 09:00-10:00
      [block('09:00', '12:00'), block('13:00', '18:00')], // free 12:00-13:00
      [allDay], // never free
    ];
    expect(bestSlot(people, 60)).toMatchObject({
      ...block('09:00', '10:00'),
      canAttend: [0],
      cannotAttend: [1, 2],
    });
  });

  it('counts each person once, however many free blocks they have', () => {
    // Alice has four free blocks of an hour or more. Bob is free for one hour, the same
    // hour as one of hers.
    const alice = [block('10:00', '10:15'), block('11:15', '11:30'), block('12:30', '13:00')];
    const bob = [block('09:00', '11:30'), block('12:30', '18:00')];
    expect(bestSlot([alice, bob], 60)).toEqual({
      ...block('11:30', '12:30'),
      canAttend: [0, 1],
      cannotAttend: [],
    });
    expect(bestSlot([alice, bob], 61)).toEqual({
      ...block('13:00', '14:01'),
      canAttend: [0],
      cannotAttend: [1],
    });
  });

  it('uses a gap exactly as long as the meeting, and the end of the day', () => {
    const people = [[block('09:00', '17:00')], [block('09:00', '17:00')], [allDay]];
    expect(bestSlot(people, 60)).toMatchObject({ ...block('17:00', '18:00'), canAttend: [0, 1] });
    expect(bestSlot(people, 61)).toBeNull();
  });

  it('returns null only when nobody is free for that long', () => {
    expect(bestSlot([[allDay], [allDay]], 1)).toBeNull();
    expect(bestSlot([[]], 541)).toBeNull();
    expect(bestSlot([[]], 540)).toEqual({ ...allDay, canAttend: [0], cannotAttend: [] });
  });

  it("does not change the caller's lists", () => {
    const people = [[block('15:00', '16:00'), block('09:00', '10:00')], [block('12:00', '13:00')]];
    const copy = structuredClone(people);
    bestSlot(people, 30);
    expect(people).toEqual(copy);
  });

  it('refuses the same wrong input as Level 2', () => {
    expect(() => bestSlot([], 30)).toThrow(/^people must be a list with at least one person/);
    expect(() => bestSlot([[{ start: 700, end: 600 }]], 30)).toThrow(
      'people[0][0] ends before it starts',
    );
    expect(() => bestSlot([[]], 0)).toThrow(/^The meeting length must be a whole number/);
    expect(() => bestSlot([[]], 30, { start: 600, end: 500 })).toThrow('day ends before it starts');
  });

  it('gives the same answer as trying every start minute, for 3,000 random groups', () => {
    const random = seededRandom(31);
    const lengths = [1, 15, 30, 45, 60, 90, 120, 240, 540, 541];
    const outcomes = { everyone: 0, some: 0, nobody: 0 };
    for (let round = 0; round < 3000; round++) {
      const people = randomPeople(random, randomInt(random, 1, 8), 10);
      const minutes = random() < 0.8 ? pickOne(random, lengths) : randomInt(random, 1, 600);
      const best = bestSlot(people, minutes);
      expect(best, JSON.stringify({ people, minutes })).toEqual(
        bestSlotSlowly(people, minutes, WORKING_DAY),
      );
      // The counting of people gives the same answer on its own, also when everyone can
      // come (bestSlot answers that case with the faster Level 2 check instead).
      const freeTimes = people.map((busy) => freeWithin(busy, WORKING_DAY));
      expect(mostPeopleFree(freeTimes, minutes, WORKING_DAY)).toEqual(best);

      // And it agrees with Level 2 about whether everyone can come, and when.
      const common = earliestCommonSlot(people, minutes);
      if (best && best.cannotAttend.length === 0) {
        expect(common).toEqual({ start: best.start, end: best.end });
        outcomes.everyone++;
      } else {
        expect(common).toBeNull();
        outcomes[best ? 'some' : 'nobody']++;
      }
    }
    // Agreeing would prove little unless all three outcomes are common.
    expect(outcomes.everyone).toBeGreaterThan(300);
    expect(outcomes.some).toBeGreaterThan(300);
    expect(outcomes.nobody).toBeGreaterThan(300);
  });

  it('handles 500 people with 30 busy blocks each', () => {
    // Everyone is busy 09:00-17:00, except that people 0-99 are free 12:00-13:00. People
    // 400-499 are busy until 18:00. Random 15-minute meetings fill each list up to 30.
    const random = seededRandom(500);
    const people: Interval[][] = Array.from({ length: 500 }, (_, person) => {
      const busy: Interval[] = [block('09:00', '12:00'), block('13:00', '17:00')];
      if (person >= 100) busy.push(block('12:00', '13:00'));
      if (person >= 400) busy.push(block('17:00', '18:00'));
      while (busy.length < 30) {
        const start = 540 + 15 * randomInt(random, 0, 31);
        if (person < 100 && start >= 720 && start < 780) continue;
        busy.push({ start, end: start + 15 });
      }
      return busy;
    });
    const best = bestSlot(people, 60)!;
    expect(best).toMatchObject(block('17:00', '18:00'));
    expect(best.canAttend).toEqual(Array.from({ length: 400 }, (_, i) => i));
    expect(bestSlot(people, 60)).toEqual(bestSlotSlowly(people, 60, WORKING_DAY));
  });
});

describe('mostPeopleFree: the counting shared with Level 4', () => {
  it('works on any range, not only the working day', () => {
    const freeTimes = [[{ start: 0, end: 100 }], [{ start: 50, end: 2000 }]];
    expect(mostPeopleFree(freeTimes, 30, { start: 0, end: 2000 })).toEqual({
      start: 50,
      end: 80,
      canAttend: [0, 1],
      cannotAttend: [],
    });
  });

  it('handles a block that lasts until the end of the range', () => {
    expect(mostPeopleFree([[{ start: 10, end: 20 }]], 10, { start: 0, end: 20 })).toMatchObject({
      start: 10,
      end: 20,
    });
  });
});
