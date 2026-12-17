import { describe, expect, it } from 'vitest';
import { bestSlot } from '../src/bestSlot.js';
import {
  bestSlotAcrossTimeZones,
  MONDAY_TO_FRIDAY,
  type Person,
  type TimeRange,
} from '../src/bestSlotAcrossTimeZones.js';
import { localDay } from '../src/timeZones.js';
import { pickOne, randomInt, randomPeople, seededRandom } from './helpers/random.js';
import { bestSlotAcrossTimeZonesSlowly } from './helpers/slowAnswers.js';

/** `utc('2026-03-02 14:00')` is that moment in UTC. */
function utc(text: string): Date {
  return new Date(`${text.replace(' ', 'T')}${text.length === 16 ? ':00' : ''}Z`);
}

function utcDay(date: string): TimeRange {
  return {
    start: utc(`${date} 00:00`),
    end: new Date(utc(`${date} 00:00`).getTime() + 86_400_000),
  };
}

const NINE_TO_SIX = { start: 9 * 60, end: 18 * 60 };
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

function person(timeZone: string, extra: Partial<Person> = {}): Person {
  return { timeZone, workingHours: NINE_TO_SIX, busy: [], ...extra };
}

const newYork = person('America/New_York');
const london = person('Europe/London');

describe('bestSlotAcrossTimeZones (Level 4): time zones and own working hours', () => {
  it('finds the hours New York and London share, which change with daylight saving time', () => {
    // Before either changes its clocks: New York is 5 hours behind, 14:00-18:00 UTC shared.
    const march2 = localDay('Europe/London', '2026-03-02');
    expect(bestSlotAcrossTimeZones([newYork, london], 60, march2)).toEqual({
      start: utc('2026-03-02 14:00'),
      end: utc('2026-03-02 15:00'),
      canAttend: [0, 1],
      cannotAttend: [],
    });
    expect(bestSlotAcrossTimeZones([newYork, london], 240, march2)).toMatchObject({
      start: utc('2026-03-02 14:00'),
      canAttend: [0, 1],
    });
    // 241 minutes fits nobody together: the earliest slot for one of them, London at 09:00.
    expect(bestSlotAcrossTimeZones([newYork, london], 241, march2)).toMatchObject({
      start: utc('2026-03-02 09:00'),
      canAttend: [1],
      cannotAttend: [0],
    });

    // New York has changed (8 March), London not yet (29 March): 4 hours apart, 13:00-18:00.
    const march16 = localDay('Europe/London', '2026-03-16');
    expect(bestSlotAcrossTimeZones([newYork, london], 300, march16)).toMatchObject({
      start: utc('2026-03-16 13:00'),
      canAttend: [0, 1],
    });

    // Both have changed: 5 hours apart again, 13:00-17:00 UTC.
    const march30 = localDay('Europe/London', '2026-03-30');
    expect(bestSlotAcrossTimeZones([newYork, london], 240, march30)).toMatchObject({
      start: utc('2026-03-30 13:00'),
      canAttend: [0, 1],
    });
    expect(bestSlotAcrossTimeZones([newYork, london], 241, march30)).toMatchObject({
      canAttend: [1],
    });
  });

  it('handles offsets of half and three quarters of an hour', () => {
    // Kolkata (+5:30) works 03:30-12:30 UTC, Kathmandu (+5:45) 03:15-12:15: 525 minutes shared.
    const people = [person('Asia/Kolkata'), person('Asia/Kathmandu')];
    expect(bestSlotAcrossTimeZones(people, 525, utcDay('2026-03-02'))).toMatchObject({
      start: utc('2026-03-02 03:30'),
      end: utc('2026-03-02 12:15'),
      canAttend: [0, 1],
    });
    expect(bestSlotAcrossTimeZones(people, 526, utcDay('2026-03-02'))).toMatchObject({
      start: utc('2026-03-02 03:15'),
      canAttend: [1],
    });
  });

  it('says who can come when the working hours never meet', () => {
    // New York 14:00-23:00 UTC, Bengaluru 03:30-12:30 UTC.
    expect(
      bestSlotAcrossTimeZones([newYork, person('Asia/Kolkata')], 30, utcDay('2026-03-02')),
    ).toEqual({
      start: utc('2026-03-02 03:30'),
      end: utc('2026-03-02 04:00'),
      canAttend: [1],
      cannotAttend: [0],
    });
  });

  it('uses each person’s own weekdays: Friday in New York is Saturday in Sydney', () => {
    // Friday 18 December in New York. Sydney (+11) works 05:00-07:00 UTC of it (its Friday
    // afternoon); its Saturday morning, 22:00 UTC onwards, overlaps New York's Friday.
    const friday = localDay('America/New_York', '2026-12-18');
    expect(
      bestSlotAcrossTimeZones([newYork, person('Australia/Sydney')], 60, friday),
    ).toMatchObject({ start: utc('2026-12-18 05:00'), canAttend: [1], cannotAttend: [0] });
    const sydneyWorksSaturdays = person('Australia/Sydney', { workingDays: [1, 2, 3, 4, 5, 6] });
    expect(bestSlotAcrossTimeZones([newYork, sydneyWorksSaturdays], 60, friday)).toMatchObject({
      start: utc('2026-12-18 22:00'),
      canAttend: [0, 1],
    });
    // Two people in Sydney with the same hours, but only one works on Saturdays. From
    // 08:00 UTC, after Sydney's Friday, so only Saturday makes a difference.
    const both = [newYork, person('Australia/Sydney'), sydneyWorksSaturdays];
    const afterSydneyFriday = { start: utc('2026-12-18 08:00'), end: friday.end };
    expect(bestSlotAcrossTimeZones(both, 60, afterSydneyFriday)).toMatchObject({
      start: utc('2026-12-18 22:00'),
      canAttend: [0, 2],
      cannotAttend: [1],
    });
  });

  it('handles working hours that cross midnight, counted on the day they start', () => {
    const nights = { start: 22 * 60, end: 6 * 60 };
    const range = { start: utc('2026-03-02 12:00'), end: utc('2026-03-03 12:00') }; // Mon-Tue
    const early = person('UTC', { workingHours: { start: 5 * 60, end: 13 * 60 } });
    expect(
      bestSlotAcrossTimeZones([person('UTC', { workingHours: nights }), early], 60, range),
    ).toMatchObject({ start: utc('2026-03-03 05:00'), canAttend: [0, 1] });
    // Monday's night shift runs into Tuesday even if only Monday is a working day...
    const mondayNights = person('UTC', { workingHours: nights, workingDays: [1] });
    expect(bestSlotAcrossTimeZones([mondayNights, early], 60, range)).toMatchObject({
      canAttend: [0, 1],
    });
    // ...and a Tuesday-only night shift starts at 22:00 on Tuesday, after this range.
    const tuesdayNights = person('UTC', { workingHours: nights, workingDays: [2] });
    expect(bestSlotAcrossTimeZones([tuesdayNights, early], 60, range)).toMatchObject({
      canAttend: [1],
      cannotAttend: [0],
    });
    // A range that starts at 02:00 on Tuesday, during Monday's night shift.
    const lateRange = { start: utc('2026-03-03 02:00'), end: utc('2026-03-03 12:00') };
    expect(bestSlotAcrossTimeZones([mondayNights], 60, lateRange)).toMatchObject({
      start: utc('2026-03-03 02:00'),
    });
  });

  it('uses the local date, which can be a day ahead of UTC', () => {
    // 18:00 UTC on Sunday 20 December is 07:00 on Monday in Auckland (+13), so Auckland's
    // Monday starts at 20:00 UTC on Sunday.
    const range = { start: utc('2026-12-20 18:00'), end: utc('2026-12-20 23:00') };
    expect(bestSlotAcrossTimeZones([person('Pacific/Auckland')], 60, range)).toMatchObject({
      start: utc('2026-12-20 20:00'),
    });
  });

  it('makes a night shift an hour shorter or longer on the nights clocks change', () => {
    const nights = (zone: string) =>
      person(zone, { workingHours: { start: 22 * 60, end: 6 * 60 }, workingDays: EVERY_DAY });
    // 22:00 on 7 March to 06:00 on 8 March in New York is 7 hours.
    const spring = { start: utc('2026-03-07 12:00'), end: utc('2026-03-08 12:00') };
    expect(bestSlotAcrossTimeZones([nights('America/New_York')], 420, spring)).toMatchObject({
      start: utc('2026-03-08 03:00'),
      end: utc('2026-03-08 10:00'),
    });
    expect(bestSlotAcrossTimeZones([nights('America/New_York')], 421, spring)).toBeNull();
    // 22:00 on 31 October to 06:00 on 1 November is 9 hours.
    const autumn = { start: utc('2026-10-31 12:00'), end: utc('2026-11-01 12:00') };
    expect(bestSlotAcrossTimeZones([nights('America/New_York')], 540, autumn)).toMatchObject({
      start: utc('2026-11-01 02:00'),
    });
    expect(bestSlotAcrossTimeZones([nights('America/New_York')], 541, autumn)).toBeNull();
  });

  it('starts working hours that fall in the skipped hour as the calendar standard says', () => {
    // 02:30-10:00 on 8 March in New York: 02:30 never happens and is read as 03:30 EDT.
    const early = person('America/New_York', {
      workingHours: { start: 150, end: 600 },
      workingDays: EVERY_DAY,
    });
    const day = localDay('America/New_York', '2026-03-08');
    expect(bestSlotAcrossTimeZones([early], 390, day)).toMatchObject({
      start: utc('2026-03-08 07:30'),
      end: utc('2026-03-08 14:00'),
    });
    expect(bestSlotAcrossTimeZones([early], 391, day)).toBeNull();
  });

  it('rounds busy times outwards to whole minutes, and starts the range on a whole minute', () => {
    const busyLondon = person('Europe/London', {
      busy: [{ start: utc('2026-03-02 14:00:30'), end: utc('2026-03-02 14:59:30') }],
    });
    expect(
      bestSlotAcrossTimeZones([newYork, busyLondon], 60, localDay('Europe/London', '2026-03-02')),
    ).toMatchObject({ start: utc('2026-03-02 15:00'), canAttend: [0, 1] });

    const fromNow = { start: utc('2026-03-02 13:59:30'), end: utc('2026-03-02 23:00') };
    expect(bestSlotAcrossTimeZones([newYork], 60, fromNow)).toMatchObject({
      start: utc('2026-03-02 14:00'),
    });
  });

  it('finds the first of the next working days that has room', () => {
    // From Friday 4 December 2026 for a week. On Friday everyone is busy, so the meeting
    // goes on Monday 7 December, not on the weekend.
    const busyFriday = (zone: string) =>
      person(zone, { busy: [{ start: utc('2026-12-04 00:00'), end: utc('2026-12-05 00:00') }] });
    const week = { start: utc('2026-12-04 00:00'), end: utc('2026-12-11 00:00') };
    expect(
      bestSlotAcrossTimeZones([busyFriday('Europe/London'), busyFriday('Europe/Berlin')], 60, week),
    ).toMatchObject({ start: utc('2026-12-07 09:00'), canAttend: [0, 1] });
  });

  it('returns null only when nobody is free for that long', () => {
    expect(bestSlotAcrossTimeZones([newYork, london], 541, utcDay('2026-03-02'))).toBeNull();
    expect(bestSlotAcrossTimeZones([newYork], 60, utcDay('2026-03-07'))).toBeNull(); // a Saturday
    expect(
      bestSlotAcrossTimeZones([newYork], 60, {
        start: utc('2026-03-02 15:00'),
        end: utc('2026-03-02 15:30'),
      }),
    ).toBeNull();
    expect(
      bestSlotAcrossTimeZones([person('UTC', { workingDays: [] })], 1, utcDay('2026-03-02')),
    ).toBeNull();
  });

  it('refuses wrong input, and says which', () => {
    const day = utcDay('2026-03-02');
    const cases: [unknown, string | RegExp][] = [
      [[], 'people must be a list with at least one person'],
      [[null], 'people[0] must be a person'],
      [[newYork, person('New_York')], /^people\[1\]\.timeZone must be a time zone name/],
      [[person('UTC', { workingHours: { start: 540, end: 540 } })], /^people\[0\]\.workingHours/],
      [[person('UTC', { workingHours: { start: 1440, end: 60 } })], /^people\[0\]\.workingHours/],
      [[person('UTC', { workingHours: { start: 540.5, end: 600 } })], /^people\[0\]\.workingHours/],
      [[person('UTC', { workingDays: [1, 7] })], /^people\[0\]\.workingDays must be a list/],
      [[person('UTC', { busy: 'none' as unknown as [] })], 'people[0].busy must be an array'],
      [
        [person('UTC', { busy: [{ start: utc('2026-03-02 10:00'), end: new Date('soon') }] })],
        'people[0].busy[0] must have a start and an end that are valid Dates',
      ],
      [
        [
          person('UTC', {
            busy: [{ start: utc('2026-03-02 10:00'), end: utc('2026-03-02 09:00') }],
          }),
        ],
        'people[0].busy[0] ends before it starts',
      ],
    ];
    for (const [people, message] of cases) {
      expect(() => bestSlotAcrossTimeZones(people as Person[], 30, day)).toThrow(message);
    }
    expect(() => bestSlotAcrossTimeZones([newYork], 0, day)).toThrow(/^The meeting length/);
    expect(() =>
      bestSlotAcrossTimeZones([newYork], 30, { start: day.end, end: day.start }),
    ).toThrow('range ends before it starts');
    expect(() =>
      bestSlotAcrossTimeZones([newYork], 30, {
        start: utc('2026-01-01 00:00'),
        end: utc('2026-02-02 00:00'),
      }),
    ).toThrow('range must be at most 31 days long');
  });

  it('keeps the default working days: a caller cannot change them', () => {
    expect(() => (MONDAY_TO_FRIDAY as number[]).push(6)).toThrow(TypeError);
  });

  it('gives the same answer as Level 3 when everyone works 09:00-18:00 UTC', () => {
    const random = seededRandom(404);
    const day = utcDay('2026-03-04');
    for (let round = 0; round < 1000; round++) {
      const busyMinutes = randomPeople(random, randomInt(random, 1, 6), 8);
      const minutes = randomInt(random, 1, 600);
      const people = busyMinutes.map((busy) =>
        person('UTC', {
          busy: busy.map(({ start, end }) => ({
            start: new Date(day.start.getTime() + start * 60_000),
            end: new Date(day.start.getTime() + end * 60_000),
          })),
        }),
      );
      const expected = bestSlot(busyMinutes, minutes);
      expect(bestSlotAcrossTimeZones(people, minutes, day)).toEqual(
        expected && {
          start: new Date(day.start.getTime() + expected.start * 60_000),
          end: new Date(day.start.getTime() + expected.end * 60_000),
          canAttend: expected.canAttend,
          cannotAttend: expected.cannotAttend,
        },
      );
    }
  });

  it('gives the same answer as reading everyone’s clock minute by minute, for 150 random groups', () => {
    const zones = [
      'UTC',
      'America/New_York',
      'America/Los_Angeles',
      'America/St_Johns',
      'Europe/London',
      'Europe/Berlin',
      'Asia/Kolkata',
      'Asia/Kathmandu',
      'Asia/Tokyo',
      'Australia/Sydney',
      'Australia/Lord_Howe',
      'Pacific/Auckland',
      'Pacific/Chatham',
    ];
    // Clock changes in these zones happen between 00:00 and 04:00 local time, so working
    // hours start and end outside that (see bestSlotAcrossTimeZonesSlowly).
    const clockTimes = [300, 360, 450, 540, 585, 600, 720, 1020, 1080, 1200, 1320, 1410];
    const startDates = [
      '2026-03-06',
      '2026-03-07',
      '2026-03-27',
      '2026-03-28',
      '2026-04-03',
      '2026-04-04',
      '2026-09-25',
      '2026-09-26',
      '2026-10-02',
      '2026-10-03',
      '2026-10-24',
      '2026-10-31',
      '2026-06-15',
      '2026-12-18',
    ];
    const random = seededRandom(9001);
    const outcomes = { everyone: 0, some: 0, nobody: 0 };
    for (let round = 0; round < 150; round++) {
      const rangeStart =
        utc(`${pickOne(random, startDates)} 00:00`).getTime() +
        randomInt(random, 0, 24 * 60) * 60_000;
      const range = {
        start: new Date(rangeStart),
        end: new Date(rangeStart + randomInt(random, 60, 2 * 24 * 60) * 60_000),
      };
      const people = Array.from({ length: randomInt(random, 1, 4) }, () => {
        const start = pickOne(random, clockTimes);
        let end = random() < 0.15 ? 1440 : pickOne(random, clockTimes);
        if (end === start) end = 1440;
        const busy = Array.from({ length: randomInt(random, 0, 6) }, () => {
          const from =
            rangeStart +
            randomInt(random, -120, 2 * 24 * 60) * 60_000 +
            (random() < 0.2 ? 30_000 : 0);
          return {
            start: new Date(from),
            end: new Date(from + pickOne(random, [0, 1, 15, 60, 180]) * 60_000),
          };
        });
        return person(pickOne(random, zones), {
          workingHours: { start, end },
          workingDays: random() < 0.5 ? undefined : EVERY_DAY.filter(() => random() < 0.6),
          busy,
        });
      });
      const minutes = pickOne(random, [1, 15, 30, 60, 90, 120, 240, 480]);
      const meeting = bestSlotAcrossTimeZones(people, minutes, range);
      expect(meeting, JSON.stringify({ people, minutes, range })).toEqual(
        bestSlotAcrossTimeZonesSlowly(people, minutes, range),
      );
      outcomes[!meeting ? 'nobody' : meeting.cannotAttend.length === 0 ? 'everyone' : 'some']++;
    }
    expect(outcomes.everyone).toBeGreaterThan(20);
    expect(outcomes.some).toBeGreaterThan(20);
    expect(outcomes.nobody).toBeGreaterThan(5);
  });
});
