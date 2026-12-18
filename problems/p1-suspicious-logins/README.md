# Problem 1: Suspicious logins

```bash
npm test -w problems/p1-suspicious-logins   # from the repository root
```

A *burst* is 3 logins by one user within 600 seconds, inclusive (logins exactly 600 s apart
count). Both numbers are configurable through `BurstRule` ([src/rule.ts](src/rule.ts)).

**Assumptions**

- Every login attempt counts, failed or not: someone guessing passwords mostly fails.
- `at` is any finite number of seconds. `NaN` or `Infinity` is refused with an error,
  because `NaN` makes every comparison false and would hide a burst silently.
- For Level 3, logins arrive in time order (they are live).

| Level | Code | Time | Memory |
|---|---|---|---|
| 1. One user, sorted | [src/hasBurst.ts](src/hasBurst.ts) | O(n) | O(1) |
| 2. Many users, any order | [src/findSuspiciousUsers.ts](src/findSuspiciousUsers.ts) | O(n log n) | O(n) |
| 3. Live, one login at a time | [src/LoginMonitor.ts](src/LoginMonitor.ts) | O(limit) per login | O(limit) per user |
| 4. Three servers | explained below | | |

## Level 1: one user's sorted login times

In a sorted list only logins next to each other need checking: is any 3 in a row at most
600 s wide? If any 3 logins fit in the window, the 3 in a row starting at the first of them
fit too. One pass, so O(n). Comparing every pair would be O(n²) for no gain, since the list
is already sorted. An unsorted list would give a wrong answer silently, so it is refused.

**Tests:** empty list; 2 logins; exactly 600 s (true) and 601 s (false); 3 in the same
second; every group of 3 checked; other rules; unsorted, `NaN` and bad rules refused;
1,000,000 logins; and 3,000 random lists checked against a slow O(n²) version.

## Level 2: many users, logins in any order

Group the times by user in a `Map`, sort each user's times, then run Level 1 on each.
Sorting costs O(n log n) in total. A `Map`, not a plain object, so ids like `__proto__`
work.

**Tests:** no logins; out of order; times sorted as numbers, not text (`9, 100, 600`);
users never mixed; `__proto__` as an id; each user listed once; `NaN` refused; 1,000 random
mixes against the slow version; one suspicious user among a million shuffled logins.

## Level 3: live, one login at a time

`LoginMonitor` keeps a `Map` from each user to their last `limit + 1` login times. For each
new login it counts how many of those are within the window, and returns `true` only when
the count is exactly `limit`: this login is the one that crossed the limit. A 4th login in
the same burst returns `false`, so each burst is reported once.

Why only the last `limit + 1` times: if an older login were still inside a later window,
the `limit + 1` newer ones would be too, so the user is over the limit either way. Older
logins can never change the answer. So each login costs O(limit), however many came before.

**Tests:** the 3rd login true and the 4th false; 600 s vs 601 s; crossing again after the
window moves on; users kept apart; a configured rule (5 in 60 s, 1 in 600 s); bad input
refused; 1,000 random streams against counting by hand; the same users flagged as Level 2;
2 million logins.

## Level 4: three servers

**What breaks:** each server only sees its own logins. An attacker who spreads 6 attempts
over 3 servers gets 2 on each, and no server ever sees 3.

**What changes:** the per-user times move out of each server's memory into one shared
store, such as Redis. On each login, a server runs the same Level 3 step in Redis: add the
time, keep the last `limit + 1`, count the ones in the window.

- **It must be atomic.** If two servers each read "2 logins" at the same moment and then
  both write, neither sees 3. Running the step as one Redis script (Lua) avoids that,
  because Redis runs one script at a time.
- **Forgetting users:** give each key an expiry of the window length, so users who stop
  logging in are deleted by Redis.
- **If Redis is down,** I would let logins through and fall back to each server's own
  Level 3 monitor, rather than lock every real user out.

Another option is to route each user to the same server, but a restart or a new server
moves users and resets their counts, so I would use the shared store.

## Going further

- **When a user is flagged:** ask for a second factor or a CAPTCHA rather than lock the
  account, otherwise anyone could lock out anyone by typing wrong passwords.
- **Users who never come back:** in Level 3 their times stay in the `Map`. A timer that
  drops users whose newest login is older than the window would fix that.
- **Logins out of order:** Level 3 assumes time order. Level 2 does not care about order,
  so it can be run over the stored logs to catch anything the live check missed.
