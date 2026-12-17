/**
 * Times Levels 2 and 3 on generated calendars.
 * Run from the repository root: npm run benchmark -w problems/p2-meeting-slots
 */
import { bestSlot } from '../src/bestSlot.js';
import { earliestCommonSlot } from '../src/earliestCommonSlot.js';
import { freeWithin } from '../src/freeBlocks.js';
import { WORKING_DAY, type Interval } from '../src/interval.js';
import { randomInt, seededRandom } from '../tests/helpers/random.js';

const MEETING = 60;

/** The median time of `runs` runs, in milliseconds. */
function medianMs(runs: number, work: () => unknown): number {
  for (let run = 0; run < 3; run++) work(); // warm up
  const times: number[] = [];
  for (let run = 0; run < runs; run++) {
    const start = performance.now();
    work();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return times[Math.floor(runs / 2)]!;
}

function formatMs(ms: number): string {
  if (ms < 1) return `${(ms * 1000).toFixed(0)} µs`;
  return ms < 10 ? `${ms.toFixed(2)} ms` : `${Math.round(ms).toLocaleString('en-US')} ms`;
}

function clock(minutes: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/**
 * `people` calendars of 30 meetings each, 15 to 60 minutes long, starting on a quarter
 * hour between 09:00 and `busyUntil`.
 */
function calendars(random: () => number, people: number, busyUntil: number): Interval[][] {
  return Array.from({ length: people }, () =>
    Array.from({ length: 30 }, () => {
      const length = 15 * randomInt(random, 1, 4);
      const start = 540 + 15 * randomInt(random, 0, (busyUntil - length - 540) / 15);
      return { start, end: start + length };
    }),
  );
}

/** The first idea: try every start minute, and check it against every busy block. O(m × n). */
function earliestByTryingEveryMinute(people: Interval[][], minutes: number): Interval | null {
  const all = people.flat();
  for (let start = WORKING_DAY.start; start + minutes <= WORKING_DAY.end; start++) {
    const end = start + minutes;
    if (all.every((busy) => busy.end <= start || end <= busy.start)) return { start, end };
  }
  return null;
}

/** Level 2's first version: all busy blocks in one list, then Level 1. O(n log n). */
function earliestBySorting(people: Interval[][], minutes: number): Interval | null {
  for (const free of freeWithin(people.flat(), WORKING_DAY)) {
    if (free.end - free.start >= minutes) return { start: free.start, end: free.start + minutes };
  }
  return null;
}

/** The first idea for "most people": every start minute, every person, every block. O(m × n). */
function mostPeopleByTryingEveryMinute(people: Interval[][], minutes: number): number {
  let most = 0;
  for (let start = WORKING_DAY.start; start + minutes <= WORKING_DAY.end; start++) {
    const end = start + minutes;
    let free = 0;
    for (const busy of people) {
      if (busy.every((block) => block.end <= start || end <= block.start)) free++;
    }
    most = Math.max(most, free);
  }
  return most;
}

/**
 * The worst case for trying every minute: nobody is busy in working hours except the last
 * person, who is busy 09:00-17:00 in 30 meetings of 16 minutes. Every start minute is
 * checked against nearly every block before the clash at the end of the list is found.
 */
function lastPersonBusy(random: () => number, people: number): Interval[][] {
  const early = calendars(random, people - 1, 1080).map((busy) =>
    busy.map(({ start, end }) => ({ start: start - 540, end: end - 540 })),
  );
  const last = Array.from({ length: 30 }, (_, i) => ({ start: 540 + 16 * i, end: 556 + 16 * i }));
  return [...early, last];
}

function sameSlot(a: Interval | null, b: Interval | null): boolean {
  return a?.start === b?.start && a?.end === b?.end;
}

function benchmarkLevel3(): void {
  console.log(`## Level 3: everyone's calendars, a ${MEETING}-minute meeting\n`);
  console.log(
    'Each person has 30 meetings of 15-60 minutes. Median of the runs, after warming up.\n',
  );
  console.log(
    '| People | Busy blocks | Calendars | Answer | Everyone: try every minute, O(m × n) | Everyone: sort (Level 2 at first), O(n log n) | Everyone: count meetings per minute (`earliestCommonSlot` now), O(n + m) | Most people: `bestSlot` | Most people: try every minute, O(m × n) |',
  );
  console.log('|---:|---:|---|---|---:|---:|---:|---:|---:|');
  const random = seededRandom(2026);
  for (const people of [500, 5_000, 50_000]) {
    for (const [label, makeCalendars] of [
      ['random, until 18:00', () => calendars(random, people, 1080)],
      ['random, until 17:00', () => calendars(random, people, 1020)],
      ['only the last person busy, until 17:00', () => lastPersonBusy(random, people)],
    ] as const) {
      const busy = makeCalendars();
      const common = earliestCommonSlot(busy, MEETING);
      const best = bestSlot(busy, MEETING)!;
      if (!sameSlot(common, earliestBySorting(busy, MEETING))) {
        throw new Error('Counting disagrees with sorting');
      }
      if (!sameSlot(common, best.cannotAttend.length === 0 ? best : null)) {
        throw new Error('Level 3 disagrees with Level 2');
      }
      const runs = people >= 50_000 ? 5 : 21;
      let naive = 'not run';
      let naiveMost = 'not run';
      if (people <= 5_000) {
        if (!sameSlot(common, earliestByTryingEveryMinute(busy, MEETING))) {
          throw new Error('Trying every minute disagrees with Level 2');
        }
        if (mostPeopleByTryingEveryMinute(busy, MEETING) !== best.canAttend.length) {
          throw new Error('Trying every minute disagrees with Level 3');
        }
        naive = formatMs(medianMs(3, () => earliestByTryingEveryMinute(busy, MEETING)));
        naiveMost = formatMs(medianMs(3, () => mostPeopleByTryingEveryMinute(busy, MEETING)));
      }
      const answer = common
        ? `everyone, ${clock(common.start)}`
        : `${best.canAttend.length.toLocaleString('en-US')} free at ${clock(best.start)}`;
      console.log(
        `| ${people.toLocaleString('en-US')} | ${(people * 30).toLocaleString('en-US')} | ${label} | ${answer} | ${naive} | ${formatMs(medianMs(runs, () => earliestBySorting(busy, MEETING)))} | ${formatMs(medianMs(runs, () => earliestCommonSlot(busy, MEETING)))} | ${formatMs(medianMs(runs, () => bestSlot(busy, MEETING)))} | ${naiveMost} |`,
      );
    }
  }
  console.log();
}

benchmarkLevel3();
