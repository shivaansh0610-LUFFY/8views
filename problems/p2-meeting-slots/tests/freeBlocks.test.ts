import { describe, expect, it } from 'vitest';
import { freeBlocks } from '../src/freeBlocks.js';
import type { Interval } from '../src/interval.js';
import { block, randomBusyTimes, randomInt, seededRandom } from './helpers/random.js';
import { freeBlocksSlowly } from './helpers/slowAnswers.js';

describe('freeBlocks (Level 1): one person, 09:00–18:00', () => {
  it('returns the whole working day when the person has no busy times', () => {
    expect(freeBlocks([])).toEqual([block('09:00', '18:00')]);
  });

  it('returns nothing when the person is busy all day', () => {
    expect(freeBlocks([block('09:00', '18:00')])).toEqual([]);
  });

  it('accepts busy times in any order and returns free blocks earliest first', () => {
    const busy = [block('15:00', '16:00'), block('10:00', '11:00'), block('12:30', '13:00')];
    expect(freeBlocks(busy)).toEqual([
      block('09:00', '10:00'),
      block('11:00', '12:30'),
      block('13:00', '15:00'),
      block('16:00', '18:00'),
    ]);
  });

  it('merges overlapping meetings, and a short meeting inside a longer one', () => {
    expect(freeBlocks([block('10:00', '11:30'), block('11:00', '12:00')])).toEqual([
      block('09:00', '10:00'),
      block('12:00', '18:00'),
    ]);
    // The short one ends first, so it must not make 11:00-14:00 look free.
    expect(freeBlocks([block('10:00', '14:00'), block('10:30', '11:00')])).toEqual([
      block('09:00', '10:00'),
      block('14:00', '18:00'),
    ]);
  });

  it('leaves no gap between meetings that touch, and no empty block at 09:00 or 18:00', () => {
    expect(freeBlocks([block('10:00', '11:00'), block('11:00', '12:00')])).toEqual([
      block('09:00', '10:00'),
      block('12:00', '18:00'),
    ]);
    expect(freeBlocks([block('09:00', '10:00'), block('17:00', '18:00')])).toEqual([
      block('10:00', '17:00'),
    ]);
  });

  it('ignores busy times outside working hours and cuts the ones that cross 09:00 or 18:00', () => {
    expect(freeBlocks([block('07:00', '08:00'), block('19:00', '23:00')])).toEqual([
      block('09:00', '18:00'),
    ]);
    expect(freeBlocks([block('08:00', '10:00'), block('17:30', '20:00')])).toEqual([
      block('10:00', '17:30'),
    ]);
  });

  it('ignores meetings 0 minutes long', () => {
    expect(freeBlocks([block('12:00', '12:00')])).toEqual([block('09:00', '18:00')]);
  });

  it("does not change the caller's list", () => {
    const busy = [block('15:00', '16:00'), block('08:00', '10:00')];
    const copy = structuredClone(busy);
    freeBlocks(busy);
    expect(busy).toEqual(copy);
  });

  it('refuses busy times that are not whole minutes of one day, and says which one', () => {
    const good = block('10:00', '11:00');
    const bad: Interval[] = [
      { start: 600, end: 540 },
      { start: NaN, end: 600 },
      { start: 540.5, end: 600 },
      { start: -1, end: 600 },
      { start: 540, end: 1441 },
      null as unknown as Interval,
    ];
    for (const item of bad) {
      expect(() => freeBlocks([good, item])).toThrow(/^busy\[1\] must be whole minutes/);
    }
    expect(() => freeBlocks(undefined as unknown as Interval[])).toThrow(
      'busy must be a list of busy blocks',
    );
  });

  it('gives the same answer as checking every minute, for 3,000 random lists', () => {
    const random = seededRandom(20261217);
    for (let round = 0; round < 3000; round++) {
      const busy = randomBusyTimes(random, randomInt(random, 0, 12));
      expect(freeBlocks(busy), JSON.stringify(busy)).toEqual(freeBlocksSlowly(busy));
    }
  });
});
