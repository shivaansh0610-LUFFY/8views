import { describe, expect, it } from 'vitest';
import { atLocalTime, DAY_MS, localDay, MINUTE_MS, momentOf } from '../src/timeZones.js';
import { pickOne, randomInt, seededRandom } from './helpers/random.js';

/** `utc('2026-03-02 14:00')` is that moment in UTC. */
function utc(text: string): Date {
  return new Date(`${text.replace(' ', 'T')}:00Z`);
}

/** The local date and clock time at `moment`, read independently of the code under test. */
function clockReading(timeZone: string, moment: number): string {
  // Swedish formatting happens to be "2026-03-08 03:30:00".
  return new Date(moment).toLocaleString('sv-SE', { timeZone, hourCycle: 'h23' });
}

describe('atLocalTime: a local clock time as a real moment', () => {
  it('uses the offset of that date', () => {
    expect(atLocalTime('America/New_York', '2026-03-02', 9 * 60)).toEqual(utc('2026-03-02 14:00'));
    expect(atLocalTime('America/New_York', '2026-03-16', 9 * 60)).toEqual(utc('2026-03-16 13:00'));
    expect(atLocalTime('Europe/London', '2026-03-16', 9 * 60)).toEqual(utc('2026-03-16 09:00'));
    expect(atLocalTime('Europe/London', '2026-03-30', 9 * 60)).toEqual(utc('2026-03-30 08:00'));
    expect(atLocalTime('UTC', '2026-03-02', 0)).toEqual(utc('2026-03-02 00:00'));
  });

  it('handles offsets that are not whole hours, and dates that differ from UTC', () => {
    expect(atLocalTime('Asia/Kolkata', '2026-03-02', 9 * 60)).toEqual(utc('2026-03-02 03:30'));
    expect(atLocalTime('Asia/Kathmandu', '2026-03-02', 9 * 60)).toEqual(utc('2026-03-02 03:15'));
    expect(atLocalTime('America/St_Johns', '2026-12-18', 9 * 60)).toEqual(utc('2026-12-18 12:30'));
    expect(atLocalTime('Australia/Sydney', '2026-12-18', 9 * 60)).toEqual(utc('2026-12-17 22:00'));
  });

  it('reads 24:00 as midnight at the end of the day', () => {
    expect(atLocalTime('America/New_York', '2026-03-08', 24 * 60)).toEqual(utc('2026-03-09 04:00'));
  });

  it('reads a time that never happens with the offset from before the clocks jump', () => {
    // New York jumps from 02:00 to 03:00; 02:30 is read as 02:30 EST, which is 03:30 EDT.
    expect(atLocalTime('America/New_York', '2026-03-08', 150)).toEqual(utc('2026-03-08 07:30'));
    // London jumps from 01:00 to 02:00.
    expect(atLocalTime('Europe/London', '2026-03-29', 90)).toEqual(utc('2026-03-29 01:30'));
    // Lord Howe Island jumps by 30 minutes, from 02:00 to 02:30.
    expect(atLocalTime('Australia/Lord_Howe', '2026-10-04', 135)).toEqual(utc('2026-10-03 15:45'));
  });

  it('takes the first of two moments when the clock reads the same time twice', () => {
    // New York goes back from 02:00 EDT to 01:00 EST: 01:30 happens at 05:30 and 06:30 UTC.
    expect(atLocalTime('America/New_York', '2026-11-01', 90)).toEqual(utc('2026-11-01 05:30'));
    // London goes back from 02:00 BST to 01:00 GMT.
    expect(atLocalTime('Europe/London', '2026-10-25', 90)).toEqual(utc('2026-10-25 00:30'));
    // Lord Howe Island goes back 30 minutes, from 02:00 to 01:30.
    expect(atLocalTime('Australia/Lord_Howe', '2026-04-05', 105)).toEqual(utc('2026-04-04 14:45'));
  });

  it('refuses unknown time zones, dates that do not exist and wrong minutes', () => {
    expect(() => atLocalTime('Mars/Olympus_Mons', '2026-03-02', 0)).toThrow(
      `timeZone must be a time zone name such as 'Europe/London', got "Mars/Olympus_Mons"`,
    );
    for (const date of ['2026-02-29', '2026-13-01', '2026-3-8', '', '2026-03-08T00:00']) {
      expect(() => atLocalTime('UTC', date, 0)).toThrow('date must be a date written YYYY-MM-DD');
    }
    for (const minutes of [-1, 1441, 1.5, NaN]) {
      expect(() => atLocalTime('UTC', '2026-03-02', minutes)).toThrow(
        'minutes must be a whole number from 0 to 1440',
      );
    }
  });

  it('turns 3,000 random local times back into the moment they came from', () => {
    const zones = [
      'America/New_York',
      'America/St_Johns',
      'Europe/London',
      'Asia/Kolkata',
      'Asia/Kathmandu',
      'Australia/Sydney',
      'Australia/Lord_Howe',
      'Pacific/Chatham',
    ];
    // Moments near this year's clock changes, and some anywhere in the year.
    const changes = [
      '2026-03-08 07:00',
      '2026-03-29 01:00',
      '2026-04-04 15:00',
      '2026-04-05 15:00',
      '2026-09-26 14:00',
      '2026-10-03 15:30',
      '2026-10-25 01:00',
      '2026-11-01 06:00',
    ].map((text) => utc(text).getTime());
    const random = seededRandom(424242);
    let twice = 0;
    for (let round = 0; round < 3000; round++) {
      const zone = pickOne(random, zones);
      const moment =
        random() < 0.7
          ? pickOne(random, changes) + randomInt(random, -180, 180) * MINUTE_MS
          : utc('2026-01-01 00:00').getTime() + randomInt(random, 0, 364 * 24 * 60) * MINUTE_MS;
      const reading = clockReading(zone, moment); // "2026-03-08 03:30:00"
      const day =
        Date.UTC(+reading.slice(0, 4), +reading.slice(5, 7) - 1, +reading.slice(8, 10)) / DAY_MS;
      const minutes = +reading.slice(11, 13) * 60 + +reading.slice(14, 16);

      const back = momentOf(zone, day, minutes);
      if (back !== moment) {
        // Only allowed when the clock read the same time earlier too: then it is the first.
        expect(back, `${zone} ${reading}`).toBeLessThan(moment);
        expect(clockReading(zone, back)).toBe(reading);
        twice++;
      }
    }
    // Some of the moments must fall in an hour that happens twice, or that case is untested.
    expect(twice).toBeGreaterThan(20);
  });
});

describe('localDay: one local day as real moments', () => {
  it('is 24 hours long, or 23, 25 or 23.5 on the days clocks change', () => {
    const hours = (zone: string, date: string) => {
      const { start, end } = localDay(zone, date);
      return (end.getTime() - start.getTime()) / 3_600_000;
    };
    expect(localDay('America/New_York', '2026-03-02')).toEqual({
      start: utc('2026-03-02 05:00'),
      end: utc('2026-03-03 05:00'),
    });
    expect(hours('America/New_York', '2026-03-08')).toBe(23);
    expect(hours('America/New_York', '2026-11-01')).toBe(25);
    expect(hours('Europe/London', '2026-03-29')).toBe(23);
    expect(hours('Australia/Lord_Howe', '2026-10-04')).toBe(23.5);
    expect(hours('Asia/Kolkata', '2026-03-29')).toBe(24);
  });
});
