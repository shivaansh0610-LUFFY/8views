import { LoginMonitor, verdictFor, type LoginVerdict } from './LoginMonitor.js';
import { assertLoginTime, assertValidRule, DEFAULT_RULE, type BurstRule } from './rule.js';

/**
 * The Level 3 step, run inside Redis.
 *
 * KEYS[1]: one user's last `limit` login times, oldest first (a Redis list).
 * ARGV: at, limit, windowSeconds, ttlSeconds.
 * Returns how many of the user's logins are in the window ending at this one, this one
 * included.
 *
 * Redis runs a script from start to end with no other command in between. So when two
 * servers record logins of the same user at the same moment, one script sees the
 * other's login: they cannot both read the old list and miss each other.
 */
export const RECORD_LOGIN_SCRIPT = `
local key = KEYS[1]
local at = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local window = tonumber(ARGV[3])

local times = redis.call('LRANGE', key, 0, -1)
local stored = ARGV[1]
local latest = times[#times]
if latest and tonumber(latest) > at then
  -- A late login is counted at the user's latest time, as in Level 3.
  at = tonumber(latest)
  stored = latest
end

local earlierInWindow = 0
for i = #times, 1, -1 do
  if tonumber(times[i]) < at - window then break end
  earlierInWindow = earlierInWindow + 1
end

redis.call('RPUSH', key, stored)
redis.call('LTRIM', key, -limit, -1)
redis.call('EXPIRE', key, ARGV[4])
return earlierInWindow + 1
`;

/** The one Redis command this needs. A client from the `redis` package has it. */
export interface RedisScripts {
  eval(script: string, options: { keys: string[]; arguments: string[] }): Promise<unknown>;
}

export interface SharedLoginMonitorOptions {
  rule?: BurstRule;
  /** Put before each user id to make the Redis key. Default `logins:`. */
  keyPrefix?: string;
  /** How long to wait for Redis before using this server's own count. Default 50 ms. */
  timeoutMs?: number;
  /** Told about every Redis failure, for logs and alerts. */
  onRedisError?: (error: unknown) => void;
}

/**
 * Seconds that server clocks may differ by. A user's key is kept for the window plus
 * this, so that a key never expires while a login could still count it.
 */
const CLOCK_MARGIN_SECONDS = 60;

/**
 * Level 4. The Level 3 check for several servers: each server makes one of these, and
 * they all share one Redis. Each login is one round trip to Redis.
 *
 * Every login is also recorded in a Level 3 monitor on this server. If Redis fails or
 * is slow, that server's own count is used, so logins keep working, and attacks that
 * land on this server are still caught.
 */
export class SharedLoginMonitor {
  readonly rule: Readonly<BurstRule>;
  private readonly local: LoginMonitor;
  private readonly keyPrefix: string;
  private readonly timeoutMs: number;
  private readonly onRedisError: (error: unknown) => void;
  private readonly ttlSeconds: string;

  constructor(
    private readonly redis: RedisScripts,
    options: SharedLoginMonitorOptions = {},
  ) {
    const rule = options.rule ?? DEFAULT_RULE;
    assertValidRule(rule);
    this.rule = Object.freeze({ ...rule });
    this.local = new LoginMonitor(rule);
    this.keyPrefix = options.keyPrefix ?? 'logins:';
    this.timeoutMs = options.timeoutMs ?? 50;
    this.onRedisError = options.onRedisError ?? (() => {});
    // Redis forgets a user who has not logged in for longer than this.
    this.ttlSeconds = String(Math.ceil(rule.windowSeconds) + CLOCK_MARGIN_SECONDS);
  }

  async record(userId: string, at: number): Promise<LoginVerdict> {
    assertLoginTime(at, `for user ${userId}`);
    const localVerdict = this.local.record(userId, at);
    try {
      const loginsInWindow = await withTimeout(
        this.redis.eval(RECORD_LOGIN_SCRIPT, {
          keys: [this.keyPrefix + userId],
          arguments: [
            String(at),
            String(this.rule.limit),
            String(this.rule.windowSeconds),
            this.ttlSeconds,
          ],
        }),
        this.timeoutMs,
      );
      return verdictFor(Number(loginsInWindow), this.rule.limit);
    } catch (error) {
      this.onRedisError(error);
      return localVerdict;
    }
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Redis did not answer within ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
