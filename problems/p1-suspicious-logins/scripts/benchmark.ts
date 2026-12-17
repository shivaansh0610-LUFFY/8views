/**
 * Times each level on generated logins.
 * Run from the repository root: npm run benchmark -w problems/p1-suspicious-logins
 * Only some levels: npm run benchmark -w problems/p1-suspicious-logins -- 3 4
 * Level 4 needs Redis: npm run db:up
 */
import { createClient } from 'redis';
import { findSuspiciousUsers, type Login } from '../src/findSuspiciousUsers.js';
import { LoginMonitor } from '../src/LoginMonitor.js';
import { SharedLoginMonitor } from '../src/SharedLoginMonitor.js';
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
  console.log(
    '| Logins | Compare every pair, O(n²) | Group by user and sort, O(n log n) | Users found |',
  );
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

interface Stream {
  name: string;
  logins: number;
  userAt: (index: number) => string;
}

/** 100 logins a second: 60,000 in each 600-second window. */
const LOGINS_PER_SECOND = 100;

function heapUsedMb(): number {
  globalThis.gc?.();
  return process.memoryUsage().heapUsed / 1024 / 1024;
}

function runStream({ name, logins, userAt }: Stream): void {
  // First run: the average, with nothing else timed, and the memory kept at the end.
  const heapBefore = heapUsedMb();
  let monitor = new LoginMonitor();
  const start = performance.now();
  for (let i = 0; i < logins; i++) monitor.record(userAt(i), i / LOGINS_PER_SECOND);
  const averageNs = ((performance.now() - start) * 1e6) / logins;
  const memoryMb = heapUsedMb() - heapBefore;
  const usersKept = monitor.rememberedUsers;

  // Second run: every call timed on its own.
  monitor = new LoginMonitor();
  const callMs = new Float64Array(logins);
  for (let i = 0; i < logins; i++) {
    const callStart = performance.now();
    monitor.record(userAt(i), i / LOGINS_PER_SECOND);
    callMs[i] = performance.now() - callStart;
  }
  callMs.sort();
  const percentile = (p: number) => callMs[Math.floor((logins - 1) * p)]!;
  const slowest = callMs[logins - 1]!;
  const overOneMs = slowest > 1 ? logins - callMs.findIndex((ms) => ms > 1) : 0;

  console.log(
    `| ${name} | ${logins.toLocaleString('en-US')} | ${Math.round(averageNs)} ns | ` +
      `${formatCall(percentile(0.5))} / ${formatCall(percentile(0.999))} / ${formatCall(slowest)} | ` +
      `${overOneMs} | ${usersKept.toLocaleString('en-US')} | ${Math.round(memoryMb)} MB |`,
  );
}

function formatCall(ms: number): string {
  if (ms < 0.001) return `${Math.round(ms * 1e6)} ns`;
  if (ms < 1) return `${(ms * 1000).toFixed(1)} µs`;
  return `${ms.toFixed(1)} ms`;
}

function benchmarkLevel3(): void {
  console.log('## Level 3: one login at a time, 100 logins a second\n');
  console.log(
    '| Stream | Logins | Average per login | One call: median / 99.9th percentile / slowest | Calls over 1 ms | Users kept at the end | Memory kept |',
  );
  console.log('|---|---:|---:|---:|---:|---:|---:|');
  const random = seededRandom(11);
  const userIds = Array.from({ length: 1_000_000 }, (_, i) => `user-${i}`);
  const randomUsers = Array.from({ length: 10_000_000 }, () => randomInt(random, 0, 999_999));
  runStream({
    name: '1,000,000 users, each login a random one',
    logins: 10_000_000,
    userAt: (i) => userIds[randomUsers[i]!]!,
  });
  runStream({
    name: 'Every login a new user, never back',
    logins: 10_000_000,
    userAt: (i) => `new-${i}`,
  });
  runStream({ name: 'One user, every login', logins: 10_000_000, userAt: () => 'attacker' });
  console.log();
}

async function benchmarkLevel4(): Promise<void> {
  console.log('## Level 4: 3 servers sharing one Redis, all on this machine\n');
  const url = process.env.REDIS_URL ?? 'redis://localhost:6380';
  const servers = [1, 2, 3].map(() => {
    const client = createClient({
      url,
      socket: { connectTimeout: 2000, reconnectStrategy: false },
    });
    // Without a listener, a connection error would end the process before the catch below.
    client.on('error', () => {});
    return client;
  });
  const connected = await Promise.allSettled(servers.map((server) => server.connect()));
  if (connected.some((result) => result.status === 'rejected')) {
    await Promise.all(servers.filter((server) => server.isOpen).map((server) => server.close()));
    console.log(`Skipped: Redis is not running at ${url}. Start it with: npm run db:up\n`);
    return;
  }
  const keyPrefix = `benchmark-logins-${process.pid}:`;
  const monitors = servers.map((server) => new SharedLoginMonitor(server, { keyPrefix }));
  const random = seededRandom(12);
  const userAt = () => `user-${randomInt(random, 0, 9_999)}`;

  // Not timed: the first calls load the script into Redis and warm up Node.
  for (let i = 0; i < 1000; i++) await monitors[i % 3]!.record(userAt(), 0);

  // One at a time: what a single login request waits for.
  const oneAtATime = 20_000;
  const callMs = new Float64Array(oneAtATime);
  for (let i = 0; i < oneAtATime; i++) {
    const callStart = performance.now();
    await monitors[i % 3]!.record(userAt(), i / LOGINS_PER_SECOND);
    callMs[i] = performance.now() - callStart;
  }
  callMs.sort();
  const percentile = (p: number) => callMs[Math.floor((oneAtATime - 1) * p)]!;

  // Many at once: each server keeps 100 logins waiting for Redis at all times.
  const manyAtOnce = 300_000;
  let sent = 0;
  const start = performance.now();
  await Promise.all(
    monitors.flatMap((monitor) =>
      Array.from({ length: 100 }, async () => {
        while (sent < manyAtOnce) {
          const i = sent++;
          await monitor.record(userAt(), i / LOGINS_PER_SECOND);
        }
      }),
    ),
  );
  const perSecond = manyAtOnce / ((performance.now() - start) / 1000);

  console.log('| Measured | Result |');
  console.log('|---|---:|');
  console.log(
    `| ${oneAtATime.toLocaleString('en-US')} logins one at a time: median / 99th percentile / slowest | ` +
      `${formatCall(percentile(0.5))} / ${formatCall(percentile(0.99))} / ${formatCall(callMs[oneAtATime - 1]!)} |`,
  );
  console.log(
    `| ${manyAtOnce.toLocaleString('en-US')} logins, 3 servers with 100 waiting each | ` +
      `${Math.round(perSecond).toLocaleString('en-US')} logins a second |`,
  );
  console.log();

  for await (const keys of servers[0]!.scanIterator({ MATCH: `${keyPrefix}*` })) {
    if (keys.length > 0) await servers[0]!.del(keys);
  }
  await Promise.all(servers.map((server) => server.close()));
}

const levels = process.argv.slice(2);
const wanted = (level: string) => levels.length === 0 || levels.includes(level);
if (wanted('2')) benchmarkLevel2();
if (wanted('3')) benchmarkLevel3();
if (wanted('4')) await benchmarkLevel4();
