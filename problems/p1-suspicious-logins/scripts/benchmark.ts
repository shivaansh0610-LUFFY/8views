/**
 * Times each level on generated logins.
 * Run from the repository root: npm run benchmark -w problems/p1-suspicious-logins
 */
import { findSuspiciousUsers, type Login } from '../src/findSuspiciousUsers.js';
import { DEFAULT_RULE, type BurstRule } from '../src/rule.js';
import { randomInt, seededRandom, shuffle } from '../tests/helpers/random.js';

const LOGINS_PER_USER = 10;

/** The median time of `runs` runs, in milliseconds. */
function medianMs(runs: number, work: () => unknown): number {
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
  return ms < 10 ? `${ms.toFixed(2)} ms` : `${Math.round(ms).toLocaleString('en-US')} ms`;
}

/** `count` logins, 10 per user, gaps of 0 to 20 minutes, in random order. */
function randomLogins(random: () => number, count: number): Login[] {
  const logins: Login[] = [];
  for (let user = 0; logins.length < count; user++) {
    let at = randomInt(random, 0, 86_400);
    for (let i = 0; i < LOGINS_PER_USER && logins.length < count; i++) {
      at += randomInt(random, 0, 1200);
      logins.push({ userId: `user-${user}`, at });
    }
  }
  return shuffle(random, logins);
}

/** What the task asks to beat: compare every login with every other. O(n²). */
function suspiciousUsersComparingEveryPair(logins: readonly Login[], rule: BurstRule): string[] {
  const suspicious = new Set<string>();
  for (const first of logins) {
    let inWindow = 0;
    for (const other of logins) {
      if (other.userId !== first.userId) continue;
      if (other.at >= first.at && other.at - first.at <= rule.windowSeconds) inWindow++;
    }
    if (inWindow >= rule.limit) suspicious.add(first.userId);
  }
  return [...suspicious];
}

function benchmarkLevel2(): void {
  console.log('## Level 2: many users, logins in any order\n');
  console.log('| Logins | Compare every pair, O(n²) | Group by user and sort, O(n log n) | Users found |');
  console.log('|---:|---:|---:|---:|');
  const random = seededRandom(10);
  for (const count of [2_000, 8_000, 32_000, 1_000_000, 4_000_000]) {
    const logins = randomLogins(random, count);
    const found = findSuspiciousUsers(logins, DEFAULT_RULE);
    const fast = medianMs(count > 100_000 ? 3 : 9, () => findSuspiciousUsers(logins));
    let slow = 'too slow to run';
    if (count <= 32_000) {
      const slowFound = suspiciousUsersComparingEveryPair(logins, DEFAULT_RULE);
      if (slowFound.length !== found.length) throw new Error('The two methods disagree');
      const runs = count > 10_000 ? 1 : 3;
      slow = formatMs(
        medianMs(runs, () => suspiciousUsersComparingEveryPair(logins, DEFAULT_RULE)),
      );
    }
    console.log(
      `| ${count.toLocaleString('en-US')} | ${slow} | ${formatMs(fast)} | ${found.length.toLocaleString('en-US')} |`,
    );
  }
  console.log();
}

benchmarkLevel2();
