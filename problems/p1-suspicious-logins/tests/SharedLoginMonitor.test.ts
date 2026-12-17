import { createClient } from 'redis';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { LoginMonitor, type LoginVerdict } from '../src/LoginMonitor.js';
import { DEFAULT_RULE, type BurstRule } from '../src/rule.js';
import { SharedLoginMonitor, type RedisScripts } from '../src/SharedLoginMonitor.js';
import { randomInt, randomStream, seededRandom } from './helpers/random.js';

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6380';

/** Every key of this test run starts with this, so the run touches nothing else. */
const KEY_PREFIX = `test-logins-${process.pid}-${Date.now()}:`;

function connect() {
  const client = createClient({
    url: REDIS_URL,
    disableOfflineQueue: true,
    socket: { connectTimeout: 2000, reconnectStrategy: false },
  });
  // Failures reach the test through the command that failed.
  client.on('error', () => {});
  return client;
}

/** Three connections stand for the three servers. */
let servers: ReturnType<typeof connect>[] = [];

beforeAll(async () => {
  servers = [connect(), connect(), connect()];
  try {
    await Promise.all(servers.map((server) => server.connect()));
  } catch (error) {
    throw new Error(`Redis is not running at ${REDIS_URL}. Start it with: npm run db:up`, {
      cause: error,
    });
  }
});

afterAll(async () => {
  const [first] = servers;
  if (first?.isReady) {
    for await (const keys of first.scanIterator({ MATCH: `${KEY_PREFIX}*` })) {
      if (keys.length > 0) await first.del(keys);
    }
  }
  await Promise.all(servers.filter((server) => server.isOpen).map((server) => server.close()));
});

/** A user id not used by any other test, so tests cannot see each other's logins. */
let usersMade = 0;
function newUser(): string {
  usersMade++;
  return `user-${usersMade}`;
}

function sharedMonitors(rule: BurstRule = DEFAULT_RULE): SharedLoginMonitor[] {
  return servers.map((server) => new SharedLoginMonitor(server, { rule, keyPrefix: KEY_PREFIX }));
}

/** Sends the logins one after another, to the servers in turn. */
async function recordInTurn(
  monitors: SharedLoginMonitor[],
  userId: string,
  times: number[],
): Promise<LoginVerdict[]> {
  const verdicts: LoginVerdict[] = [];
  for (const [i, at] of times.entries()) {
    verdicts.push(await monitors[i % monitors.length]!.record(userId, at));
  }
  return verdicts;
}

describe('SharedLoginMonitor (Level 4): 3 servers sharing one Redis', () => {
  it('is needed: a Level 3 monitor on each server misses logins spread over the servers', () => {
    const separate = [new LoginMonitor(), new LoginMonitor(), new LoginMonitor()];
    const verdicts = [0, 10, 20, 30, 40, 50].map((at, i) => separate[i % 3]!.record('u', at));
    // 6 logins in 50 seconds, and no server ever sees more than 2.
    expect(verdicts).toEqual(Array(6).fill('under'));
  });

  it('counts logins spread over the 3 servers together', async () => {
    expect(await recordInTurn(sharedMonitors(), newUser(), [0, 10, 20, 30, 40, 50])).toEqual([
      'under',
      'under',
      'crossed',
      'still-over',
      'still-over',
      'still-over',
    ]);
  });

  it('counts each login once when the servers send them at the same moment', async () => {
    const monitors = sharedMonitors();
    for (let round = 0; round < 20; round++) {
      const user = newUser();
      const verdicts = await Promise.all(
        Array.from({ length: 6 }, (_, i) => monitors[i % 3]!.record(user, 1000)),
      );
      // Whatever order Redis ran them in, exactly one login reached the limit.
      expect(verdicts.sort()).toEqual([
        'crossed',
        'still-over',
        'still-over',
        'still-over',
        'under',
        'under',
      ]);
    }
  });

  it('gives the same answers as Level 3, for 100 random streams spread over the servers', async () => {
    const random = seededRandom(7);
    const monitors = sharedMonitors();
    for (let round = 0; round < 100; round++) {
      // Each stream gets its own user ids, so streams do not mix in Redis.
      const stream = randomStream(random, randomInt(random, 1, 4), randomInt(random, 0, 25)).map(
        (login) => ({ ...login, userId: `round-${round}-${login.userId}` }),
      );

      const level3 = new LoginMonitor();
      const expected = stream.map(({ userId, at }) => level3.record(userId, at));
      const actual: LoginVerdict[] = [];
      for (const { userId, at } of stream) {
        actual.push(await monitors[randomInt(random, 0, 2)]!.record(userId, at));
      }
      expect(actual, JSON.stringify(stream)).toEqual(expected);
    }
  });

  it('keeps only the last 3 times of a user, and lets Redis forget the user', async () => {
    const user = newUser();
    const monitors = sharedMonitors();
    await recordInTurn(monitors, user, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const key = monitors[0]!.keyFor(user);
    expect(await servers[0]!.lRange(key, 0, -1)).toEqual(['7', '8', '9']);
    // The window (600 s) plus 60 s for clocks that differ between servers.
    const ttl = await servers[0]!.ttl(key);
    expect(ttl).toBeGreaterThan(600);
    expect(ttl).toBeLessThanOrEqual(660);
  });

  it("counts a login that arrives late at the user's latest time, as Level 3 does", async () => {
    expect(await recordInTurn(sharedMonitors(), newUser(), [1000, 998, 1599])).toEqual([
      'under',
      'under',
      'crossed',
    ]);
  });

  it('follows a configured rule, and keeps the key for a window of 0 seconds', async () => {
    const monitors = sharedMonitors({ limit: 2, windowSeconds: 0 });
    const user = newUser();
    expect(await recordInTurn(monitors, user, [5, 5, 6])).toEqual(['under', 'crossed', 'under']);
    // EXPIRE with 0 would delete the key at once; the 60 s margin keeps it.
    expect(await servers[0]!.ttl(monitors[0]!.keyFor(user))).toBeGreaterThan(0);
  });

  it('keeps user ids apart, even ones that look like key syntax', async () => {
    const monitors = sharedMonitors();
    const base = newUser();
    for (const id of [base, `${base}:x`, `${base} x`, `{${base}}`]) {
      expect(await monitors[0]!.record(id, 0)).toBe('under');
    }
    expect(await recordInTurn(monitors, base, [1, 2])).toEqual(['under', 'crossed']);
  });

  it('keeps a separate list for each rule, so one rule cannot trim away what another needs', async () => {
    const rule = { limit: 5, windowSeconds: 600 };
    const [first, second] = [0, 1].map(
      (i) => new SharedLoginMonitor(servers[i]!, { rule, keyPrefix: KEY_PREFIX }),
    );
    const twoLogins = new SharedLoginMonitor(servers[2]!, {
      rule: { limit: 2, windowSeconds: 600 },
      keyPrefix: KEY_PREFIX,
    });
    const user = newUser();
    await recordInTurn([first!, second!], user, [0, 1, 2, 3]);
    // In a list shared by both rules, this would keep only the last 2 times.
    await twoLogins.record(user, 4);
    // The 5th login under the first rule. Its server saw only 3 of them itself.
    expect(await first!.record(user, 5)).toBe('crossed');
  });

  it('still counts logins this server recorded while Redis was failing', async () => {
    let failNext = true;
    const flaky: RedisScripts = {
      eval: (script, options) => {
        if (!failNext) return servers[0]!.eval(script, options);
        failNext = false;
        return Promise.reject(new Error('connection lost'));
      },
    };
    const monitor = new SharedLoginMonitor(flaky, {
      keyPrefix: KEY_PREFIX,
      onRedisError: () => {},
    });
    const user = newUser();
    const verdicts = [];
    for (const at of [0, 10, 20]) verdicts.push(await monitor.record(user, at));
    // Redis missed the first login and counts 2; this server counted all 3.
    expect(verdicts).toEqual(['under', 'under', 'crossed']);
  });

  it('logs Redis failures when no handler is given', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const monitor = new SharedLoginMonitor({ eval: () => Promise.reject(new Error('down')) });
      await monitor.record('u', 0);
      expect(log).toHaveBeenCalledTimes(1);
      expect(String(log.mock.calls[0]![0])).toContain('Redis failed');
    } finally {
      log.mockRestore();
    }
  });

  it("uses this server's own count when Redis fails, and reports the error", async () => {
    const errors: unknown[] = [];
    const broken: RedisScripts = { eval: () => Promise.reject(new Error('connection refused')) };
    const monitor = new SharedLoginMonitor(broken, { onRedisError: (error) => errors.push(error) });
    const verdicts = [];
    for (const at of [0, 10, 20]) verdicts.push(await monitor.record('u', at));
    expect(verdicts).toEqual(['under', 'under', 'crossed']);
    expect(errors.map(String)).toEqual(Array(3).fill('Error: connection refused'));
  });

  it("uses this server's own count when Redis does not answer in time", async () => {
    const errors: unknown[] = [];
    const silent: RedisScripts = { eval: () => new Promise(() => {}) };
    const monitor = new SharedLoginMonitor(silent, {
      timeoutMs: 20,
      onRedisError: (error) => errors.push(error),
    });
    const started = performance.now();
    expect(await monitor.record('u', 0)).toBe('under');
    expect(performance.now() - started).toBeLessThan(1000);
    expect(errors.map(String)).toEqual(['Error: Redis did not answer within 20 ms']);
  });
});
