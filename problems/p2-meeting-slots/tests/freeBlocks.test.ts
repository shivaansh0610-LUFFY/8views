import { describe, expect, it } from 'vitest';
import { freeBlocks } from '../src/freeBlocks.js';
import { WORKING_DAY, type Interval } from '../src/interval.js';
import { block, pickOne, randomBusyTimes, randomInt, seededRandom } from './helpers/random.js';
import { freeBlocksSlowly } from './helpers/slowAnswers.js';

describe('freeBlocks (Level 1): one person, 09:00–18:00', () => {
  it('returns the whole working day when the person has no busy times', () => {
    expect(freeBlocks([])).toEqual([block('09:00', '18:00')]);
  });

  it('returns nothing when the person is busy all day', () => {
    expect(freeBlocks([block('09:00', '18:00')])).toEqual([]);
    expect(freeBlocks([block('00:00', '24:00')])).toEqual([]);
  });

  it('splits the day around one meeting', () => {
    expect(freeBlocks([block('12:00', '13:00')])).toEqual([
      block('09:00', '12:00'),
      block('13:00', '18:00'),
    ]);
  });

  it('returns no empty block when a meeting starts at 09:00 or ends at 18:00', () => {
    expect(freeBlocks([block('09:00', '10:00')])).toEqual([block('10:00', '18:00')]);
    expect(freeBlocks([block('17:00', '18:00')])).toEqual([block('09:00', '17:00')]);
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

  it('merges overlapping meetings', () => {
    expect(freeBlocks([block('10:00', '11:30'), block('11:00', '12:00')])).toEqual([
      block('09:00', '10:00'),
      block('12:00', '18:00'),
    ]);
  });

  it('handles a short meeting inside a longer one', () => {
    // The short one ends first, so it must not make 11:00-14:00 look free.
    expect(freeBlocks([block('10:00', '14:00'), block('10:30', '11:00')])).toEqual([
      block('09:00', '10:00'),
      block('14:00', '18:00'),
    ]);
  });

  it('leaves no gap between meetings that touch, and a 1-minute gap when there is one', () => {
    expect(freeBlocks([block('10:00', '11:00'), block('11:00', '12:00')])).toEqual([
      block('09:00', '10:00'),
      block('12:00', '18:00'),
    ]);
    expect(freeBlocks([block('10:00', '11:00'), block('11:01', '12:00')])).toEqual([
      block('09:00', '10:00'),
      block('11:00', '11:01'),
      block('12:00', '18:00'),
    ]);
  });

  it('ignores busy times outside working hours and cuts the ones that cross 09:00 or 18:00', () => {
    expect(freeBlocks([block('07:00', '08:00'), block('19:00', '23:00')])).toEqual([
      block('09:00', '18:00'),
    ]);
    expect(freeBlocks([block('00:00', '09:00'), block('18:00', '24:00')])).toEqual([
      block('09:00', '18:00'),
    ]);
    expect(freeBlocks([block('08:00', '10:00'), block('17:30', '20:00')])).toEqual([
      block('10:00', '17:30'),
    ]);
  });

  it('ignores meetings 0 minutes long and repeated meetings', () => {
    expect(freeBlocks([block('12:00', '12:00')])).toEqual([block('09:00', '18:00')]);
    const repeated = [block('12:00', '13:00'), block('12:00', '13:00'), block('12:00', '13:00')];
    expect(freeBlocks(repeated)).toEqual([block('09:00', '12:00'), block('13:00', '18:00')]);
  });

  it("does not change the caller's list", () => {
    const busy = [block('15:00', '16:00'), block('08:00', '10:00')];
    const copy = structuredClone(busy);
    freeBlocks(busy);
    expect(busy).toEqual(copy);
  });

  it('works with another working day', () => {
    expect(freeBlocks([block('12:00', '13:00')], block('00:00', '24:00'))).toEqual([
      block('00:00', '12:00'),
      block('13:00', '24:00'),
    ]);
    expect(freeBlocks([], block('12:00', '12:00'))).toEqual([]);
  });

  it('refuses busy times that are not whole minutes of one day, and says which one', () => {
    const good = block('10:00', '11:00');
    expect(() => freeBlocks([good, { start: 600, end: 540 }])).toThrow(
      'busy[1] ends before it starts: start 600, end 540',
    );
    const bad: Interval[] = [
      { start: NaN, end: 600 },
      { start: 540, end: Infinity },
      { start: 540.5, end: 600 },
      { start: -1, end: 600 },
      { start: 540, end: 1441 },
      { start: '540', end: 600 } as unknown as Interval,
      { start: 540 } as Interval,
      null as unknown as Interval,
    ];
    for (const item of bad) {
      expect(() => freeBlocks([good, good, item])).toThrow(
        /^busy\[2\] must have a start and an end/,
      );
    }
    expect(() => freeBlocks(undefined as unknown as Interval[])).toThrow(
      'busy must be an array of busy blocks',
    );
  });

  it('refuses a working day that is not whole minutes of one day', () => {
    expect(() => freeBlocks([], { start: 1080, end: 540 })).toThrow('day ends before it starts');
    expect(() => freeBlocks([], { start: 540, end: 1500 })).toThrow(/^day must have/);
  });

  it('keeps the default working day: a caller cannot change it', () => {
    expect(() => {
      (WORKING_DAY as Interval).start = 0;
    }).toThrow(TypeError);
    expect(freeBlocks([])).toEqual([block('09:00', '18:00')]);
  });

  it('gives the same answer as checking every minute, for 3,000 random lists', () => {
    const random = seededRandom(20261217);
    let fullyBusy = 0;
    let fullyFree = 0;
    for (let round = 0; round < 3000; round++) {
      const busy = randomBusyTimes(random, randomInt(random, 0, 12));
      const day =
        random() < 0.8
          ? WORKING_DAY
          : pickOne(random, [block('00:00', '24:00'), block('08:00', '08:30')]);
      const free = freeBlocks(busy, day);
      expect(free, JSON.stringify({ busy, day })).toEqual(freeBlocksSlowly(busy, day));
      if (free.length === 0) fullyBusy++;
      if (free.length === 1 && free[0]!.start === day.start && free[0]!.end === day.end)
        fullyFree++;
    }
    // Agreeing would prove little if almost every list were empty or covered the whole day.
    expect(fullyBusy).toBeGreaterThan(30);
    expect(fullyBusy).toBeLessThan(1000);
    expect(fullyFree).toBeGreaterThan(30);
    expect(fullyFree).toBeLessThan(1000);
  });

  it('handles 1,000,000 busy blocks', () => {
    // One-minute meetings at random minutes of the day, except in these three gaps. A
    // million of them cover every other minute, so exactly the gaps are left free.
    const random = seededRandom(7);
    const gaps = [block('10:00', '10:05'), block('13:17', '13:18'), block('17:59', '18:00')];
    const inGap = (minute: number) => gaps.some((gap) => gap.start <= minute && minute < gap.end);
    const busy: Interval[] = [];
    while (busy.length < 1_000_000) {
      const minute = randomInt(random, 0, 1439);
      if (!inGap(minute)) busy.push({ start: minute, end: minute + 1 });
    }
    expect(freeBlocks(busy)).toEqual(gaps);
  });
});
