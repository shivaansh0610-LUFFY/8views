# Problem 1: Suspicious logins

Every login is `{ userId, at }`, with `at` in seconds. Many logins by one user in a short
time can mean someone is guessing the password.

```bash
# from the repository root
npm run db:up                               # Level 4 needs Redis (port 6380); Levels 1-3 need nothing
npm test -w problems/p1-suspicious-logins
```

**Words used below.** A *burst* is `limit` logins by one user within `windowSeconds`,
inclusive: by default 3 logins within 600 seconds. "Inclusive" means logins exactly 600
seconds apart still count. Both numbers are in one `BurstRule` ([src/rule.ts](src/rule.ts)).

**Assumptions**

- Every login attempt counts, whether the password was right or not. Someone guessing
  passwords mostly fails, so counting only successful logins would miss them.
- `at` can be any finite number of seconds: negative, fractional and equal times are all
  allowed. Anything else (`NaN`, `Infinity`) is refused with an error that says where it
  is, because `NaN` makes every comparison false and would hide a burst without any error.
- `userId` is a string. Two logins with the same id are the same user.

| Level | Code | Tests |
|---|---|---|
| 1. One user, sorted | [src/hasBurst.ts](src/hasBurst.ts) | [tests/hasBurst.test.ts](tests/hasBurst.test.ts) |
| 2. Many users, any order | [src/findSuspiciousUsers.ts](src/findSuspiciousUsers.ts) | [tests/findSuspiciousUsers.test.ts](tests/findSuspiciousUsers.test.ts) |
| 3. Live, one login at a time | [src/LoginMonitor.ts](src/LoginMonitor.ts) | [tests/LoginMonitor.test.ts](tests/LoginMonitor.test.ts) |
| 4. Three servers | [src/SharedLoginMonitor.ts](src/SharedLoginMonitor.ts) | [tests/SharedLoginMonitor.test.ts](tests/SharedLoginMonitor.test.ts) |

Speed measurements: `npm run benchmark -w problems/p1-suspicious-logins` (about 3 minutes).
The numbers below are from one run on my laptop (Node 22). Times vary between runs: the
slowest Level 2 case took 5.0, 6.6 and 7.7 s in three runs.

## Level 1: one user's sorted login times

**Idea.** In a sorted list, only logins next to each other need checking: is any group of
3 in a row at most 600 seconds wide? If any 3 logins fit in the window, the 3 in a row that
start at the first of them fit too, because the logins in between are no later than the
last one.

**Cost.** Time O(n) and memory O(1), for n logins: one pass over the list.

**Options considered.** Checking every group of 3 is O(n³), and every pair O(n²). Both
need no sorting, but the input is already sorted, so neither has any advantage.

**Sorted input is checked, not trusted.** An unsorted list gives a wrong answer without
any error, so `hasBurst` refuses it and says which position is out of order. The check is
part of the same O(n) pass.

**Test cases** ([tests/hasBurst.test.ts](tests/hasBurst.test.ts)):

| Case | Input | Expected |
|---|---|---|
| Too few logins | `[]`, `[100]`, `[100, 100]` | false |
| Exactly 600 s wide (inclusive) | `[0, 300, 600]` | true |
| One second too wide | `[0, 300, 601]` | false |
| Same second | `[5, 5, 5]` | true |
| Burst at the start, middle, end of a long list | 50 logins 1,000 s apart, plus 3 close ones | true |
| Every 2 in a row close, no 3 | 1,000 logins 301 s apart | false |
| Every group of 3 checked | `[0, 100, 600, 1000]` / `[0, 100, 700, 701]` / `[0, 700, 1000, 1300]` | true / false / true |
| Negative and fractional | `[-10, -5, 590]` / `[0, 0.5, 600.5]` | true / false |
| Unsorted | `[0, 700, 100]` | error naming position 2 |
| Not a number | `[0, NaN, 5]`, `[0, Infinity]` | error naming the position |
| Other rules | limit 1, limit 2, window 0 | as expected |
| Rules that make no sense | limit 0, -1, 2.5, NaN; window -1, NaN, Infinity | error |
| A caller changes `DEFAULT_RULE` | `{ limit: 3, windowSeconds: 600 }` | refused (it is frozen), and the default still applies |
| Random lists | 3,000 lists of 0–12 logins, limit 1–5, window 0/300/600, compared with an O(n²) check | same answer every time |
| Large input | 1,000,000 logins, then with a burst added at the end | false, then true |

The random lists use a seeded generator, so a failure can be repeated exactly. Their gaps
are often 300, 600 or one second either side, so many of them land exactly on the
boundary. The test also checks that between a third and two thirds of them contain a burst;
otherwise agreeing with the slow check would prove little.

**Breaking it on purpose.** I made three deliberate mistakes to see whether the tests catch
them: a window that excludes exactly 600 s (5 tests failed), groups of 2 instead of 3
(7 failed), and no sort check (2 failed).

## Level 2: many users, logins in any order

**Idea.** Put each user's times in their own list (one pass, with a `Map` from user id to
times), sort each list, and run the Level 1 check on it. A burst only ever involves one
user, so the users never need to be compared with each other.

**Cost.** Time O(n log n) at worst, for n logins: sorting a user with k logins costs
k log k, and all users together add up to at most n log n (when one user has every login).
Grouping is O(n). Memory O(n), for the grouped times.

**Options considered.**

| Option | Time | Why not |
|---|---|---|
| Compare every login with every other | O(n²) | What the task asks to beat. At 32,000 logins it takes 5 to 8 s (table below). |
| Sort all logins by user, then time, and scan once | O(n log n) | Same cost, but compares user ids as text on every step, and cannot reuse Level 1 as it is. |
| **Group by user, sort each user** (chosen) | O(n log n) | Short, reuses Level 1 unchanged, and each sort is small. |
| 600-second buckets per user, no sorting | O(n) expected | Removes the log n, but more code and more edge cases (bursts that cross a bucket edge). Sorting 1 million logins already takes a fraction of a second, so I kept the simpler code. |

**Details that are easy to get wrong.**

- `times.sort()` with no compare function sorts numbers as text: 100 comes before 9.
  The code sorts with `(a, b) => a - b`, and a test fails if that is removed.
- A plain object used as a dictionary breaks for a user id such as `__proto__` or
  `constructor`, which every object already has. A `Map` has no such keys, and a test
  uses those ids.
- Each user is listed once, however many bursts they have, in the order users first appear
  in the input, so the answer is the same every time for the same input.
- The input array is not changed: the times are copied into new lists before sorting.

**Measured** (10 logins per user, gaps of 0 to 20 minutes, random order; the two methods
are checked to find the same users). Grouping and sorting: the median of 3 to 9 runs.
Comparing every pair: the median of 3 runs, and a single run at 32,000 logins.

| Logins | Compare every pair, O(n²) | Group by user and sort, O(n log n) |
|---:|---:|---:|
| 2,000 | 13 ms | 0.23 ms |
| 8,000 | 277 ms | 0.69 ms |
| 32,000 | 7,730 ms | 3.3 ms |
| 1,000,000 | too slow to run | 314 ms |
| 4,000,000 | too slow to run | 2,338 ms |

Comparing every pair is O(n²), so 4 times the logins should take 16 times as long; here it
took 21 to 28 times as long. Grouping and sorting is more than 2,000 times faster already
at 32,000 logins. From 1 to 4 million logins it takes about 7 times as long, more than
n log n alone would explain. My guess is that memory is the cause (4 million login objects
and their grouped copies), but I have not measured that.

**Test cases** ([tests/findSuspiciousUsers.test.ts](tests/findSuspiciousUsers.test.ts)):

| Case | Expected |
|---|---|
| No logins | `[]` |
| One user's burst given out of order (`600, 0, 300`) | found |
| `100, 600, 9`: a burst only when sorted as numbers | found |
| Different users' logins close together, none with 3 of their own | `[]` |
| Ids that only look alike (`alice`, `Alice`, `alice `, `1`, `01`) | different users |
| Ids `__proto__` and `constructor` with bursts | both found |
| A user with two bursts; users whose bursts come in a different order from their first logins | each once, in order of first appearance |
| Exactly 600 s and 601 s wide, shuffled | only the 600 s one |
| Another rule (2 within 60 s) | as expected |
| The input list | unchanged afterwards |
| A login time that is `NaN` | error naming the login |
| 1,000 random mixes of 1–6 users, shuffled, compared with the O(n²) check per user | same users, same order |
| 1,000,000 logins of 100,000 users in random order, one with a burst | only that user |

**Breaking it on purpose:** sorting with the default text sort (3 tests failed), not
sorting (6 failed), and a plain object instead of a `Map` (1 failed).

## Level 3: live, one login at a time

```ts
const monitor = new LoginMonitor({ limit: 3, windowSeconds: 600 }); // the default
monitor.record('alice', 1000); // 'under'
monitor.record('alice', 1100); // 'under'
monitor.record('alice', 1200); // 'crossed': this login reached the limit
monitor.record('alice', 1300); // 'still-over'
```

**What the answer means.** The task asks whether this user *just crossed* the limit. Read
literally, that is only the login that reaches it. But the logins after it, in the same
burst, are just as suspicious. So `record` gives one of three answers, counting the logins
in the 600 s up to and including this one:

| Answer | Logins in the window | What the app would do |
|---|---|---|
| `under` | fewer than 3 | nothing |
| `crossed` | exactly 3: this login reached the limit | ask for a second factor, and alert someone once |
| `still-over` | more than 3: the user was already at the limit | ask for a second factor, no new alert |

A user who drops below the limit (an old login leaves the window) and reaches it again
gets `crossed` again: that is a new burst.

**Idea: keep only what can still change an answer.**

1. *Each user's last 3 login times, not their whole history.* To answer, I need how many
   of the user's earlier logins are within 600 s of this one. The newest logins are the
   closest, and 3 of them are enough to tell `crossed` (2 earlier ones in the window) from
   `still-over` (3). Older logins can never matter again.
2. *Forget users who have been away for more than a whole window.* Their kept times can
   never be in the window of a later login. Users are kept in two Maps, one per
   *generation* of 660 s (the window plus 60 s for logins that arrive late, below): those
   whose latest login is in the current generation, and those in the one before. When a
   new generation starts, the older Map is dropped whole and the current one takes its
   place. A user who logs in again is moved to the current Map.

**Cost.** Each login is O(limit) time: count the kept times from the newest, add this one
and drop the oldest, plus a few Map operations. It does not depend on how many logins came
before. Memory is O(limit) for each user who logged in within the last two generations
(2 × 660 s); users idle for longer are forgotten.

**Options considered.**

| Option | Each login | Memory | Why not |
|---|---|---|---|
| Keep every login and rerun Level 2 | grows forever | every login ever | Slower and bigger with every login. |
| Keep each user's logins within the last 600 s (a queue) | O(1) on average | every login in the window | Someone sending 1 million logins in 10 minutes would make it keep 1 million times for one user. |
| Count logins per fixed 10-minute block | O(1) | one counter per user | Wrong answers: 2 logins at 9:59 and 1 at 10:01 cross a block edge and are missed. |
| **The last `limit` times per user** (chosen) | O(limit) | `limit` numbers per active user | Exact, and memory does not follow the attacker. |

**Forgetting users: my first version was too slow, and measuring showed it.** My first
version kept all users in one Map, in the order they last logged in (moving a user to the
end on every login), and after each login removed users from the front until it reached
one still active. On paper that is O(1) per login on average. Measured, it took about
19 µs per login at 800,000 logins, and more as more users were kept. The one-user case
stayed fast, and so did the same code with forgetting turned off. The reason, as far as I
can tell, is how V8 stores a Map: a deleted entry leaves a hole until the Map is rebuilt,
and every new loop over the Map starts at the front and steps over all of the holes. This
design deletes on every login, so each loop stepped over tens of thousands of holes. I
tried two fixes before the one I kept:

| Version | Average per login | Slowest single steps |
|---|---|---|
| One Map in login order, removing from the front after each login | ~19 µs at 800,000 logins, and growing | (too slow to run at 10 million) |
| A full pass over the Map every N logins (N = the users kept after the last pass) | ~0.5 µs at 10 million | the pass itself: 8 ms typical, 210 ms the slowest |
| One pass spread over many logins, checking 2 users per login | ~0.5–0.7 µs at 10 million | up to 7.5 ms; I did not check how much of that was garbage collection |
| **Two generations, dropping a whole Map** (chosen) | see the table below | nothing is looped over |

Dropping a whole Map loops over nothing, so how fast it is does not depend on how V8
stores a Map. The garbage collector frees the dropped Map later. The cost is that a user
can be kept for up to two generations (2 × 660 s) instead of one window.

My first try at a full pass every N logins never ran: I compared "logins since the last
pass" with "users kept now", and while every login is a new user both grow by one, so
the first never catches up. N has to be set once, at the end of each pass.

**Logins that arrive late.** A login can reach the monitor after later logins (for
example, from a server whose clock is a little behind). Two rules handle that:

- It is counted at its user's latest time so far, so each user's kept times stay sorted.
  The answer is then off by at most how late the login was: a login 2 seconds late can
  turn a 601-second group into a burst.
- Users are kept 60 s longer than the window (`LATE_LOGIN_MARGIN_SECONDS` in
  [src/rule.ts](src/rule.ts)), so a login up to 60 s late always finds its user.

My first version had no margin: each generation was exactly the window. The automated
review on the pull request found that a login only 2 s late could then arrive just after
its user was forgotten at a generation boundary. Logins at 598 and 599, then another
user's login at 1200 starts a new generation, then this user's login at 1198 arrives: 598,
599 and 1198 are a burst, but the answer was `under`. I had written here that only a
login more than a whole window late could miss, which was wrong. A test now covers that
case, and 1,000 random streams with logins up to 60 s late are checked against counting
by hand. A login more than 60 s late can still miss, and a test shows one that does. The
Level 2 check, run over the stored log, does not depend on arrival order at all, so it can
catch anything the live check missed.

**Measured**

10 million logins at 100 a second, so 60,000 logins in each 600-second window. The first
run times the whole stream; a second run times every call on its own.

| Stream | Average per login | One call: median / 99.9th percentile / slowest | Calls over 1 ms | Users kept at the end | Memory kept |
|---|---:|---:|---:|---:|---:|
| 1,000,000 users, each login a random one | 381 ns | 334 ns / 4.4 µs / 41.8 ms | 292 | 95,165 | 19 MB |
| Every login a new user, never back | 254 ns | 125 ns / 1.4 µs / 31.5 ms | 418 | 100,000 | 26 MB |
| One user, every login (one account under attack) | 22 ns | 42 ns / 125 ns / 17.3 ms | 1 | 1 | 0 MB |

- Under half a microsecond per login on average over 10 million logins, and 99.9% of
  calls take under 5 µs. My first version took about 19 µs per login already at 800,000.
- The users kept are between one window's worth (60,000) and two generations' worth
  (132,000), as designed, in about 20 MB: roughly 200 to 260 bytes per user.
- One account under attack costs one user's worth of memory, however many logins it gets.
- About 300 to 400 calls in 10 million took over 1 ms. I ran the second stream again with
  `node --trace-gc`, which logs every garbage-collection pause: 328 pauses were over 1 ms
  (the longest 8 ms). That is roughly as many as the slow calls, so I believe they are
  garbage-collection pauses rather than the monitor's own work. The benchmark also holds
  two arrays of 10 million numbers, which may explain why its slowest calls are longer.

**Test cases** ([tests/LoginMonitor.test.ts](tests/LoginMonitor.test.ts)):

| Case | Expected |
|---|---|
| 4 logins within 600 s | `under`, `under`, `crossed`, `still-over` |
| 3 logins exactly 600 s wide / 601 s wide | `crossed` / `under` |
| A burst, a quiet gap, another burst | `crossed` again for the second burst |
| `0, 100, 200, 700`: the user drops to 2 just after 600 s, then reaches 3 again | `crossed`, `crossed` |
| 4 logins in the same second | `under`, `under`, `crossed`, `still-over` |
| 3 users logging in at the same seconds | each counted on their own |
| Limit 5 in 60 s; limit 1 | as expected, including a new crossing as the window moves |
| The caller changes their rule object afterwards | the monitor is not affected |
| Limit 0; a `NaN` time | error |
| A login 2 s late | counted at the latest time: off by those 2 s, no more |
| 598, 599, then another user at 1200, then 1198 arriving 2 s late | `crossed`: the user was not forgotten |
| The same, but the other user at 2000 (the login is 802 s late) | `under`: where it stops working |
| A login exactly 600 s ago, after 60 other users moved time on | still counts |
| A user at 0, then time at 1319 and at 1320 (generations of 660 s) | kept, then forgotten |
| A gap longer than a window | everyone before it is forgotten |
| A window of 0 s | same-second logins cross, and users are still forgotten |
| One user back every 10 s while 10,000 others come once | that user is never forgotten; at most the last 2 generations of others are kept |
| 1,000 random streams (1–4 users, limit 1–4, window 0 or 600, gaps often on the 600 s edge or longer than a window) | every answer equals counting by hand, O(n²) |
| 1,000 random streams where 30% of logins arrive up to 60 s late | every answer equals counting by hand, each login at its user's latest time |
| 300 random streams | the users who ever get `crossed` are exactly the users Level 2 finds |
| 2 million logins, each user 5 times then never again | 400,000 crossings; between 121 and 265 users kept, not 400,000 |

**Breaking it on purpose:**

| Mistake | Tests that failed |
|---|---|
| Keeping 2 times per user instead of 3 (cannot tell `crossed` from `still-over`) | 8 |
| A window that leaves out exactly 600 s | 8 |
| Never starting a new generation (never forgetting) | 6 |
| Keeping the current users across a gap of more than a window | 3 |
| Generations half as long (forgetting too early) | 9 |
| Not looking in the previous generation | 8 |
| No margin for late logins (my first version) | 3 |
| Generations exactly as long as the window, so 0 s for a window of 0 | 3. Before I added the window-of-0 test, a mistake like this passed every test: answers stayed right, but nobody was ever forgotten. |
| Not counting a late login at the latest time | 2 |

## Level 4: three servers

**What breaks.** With a Level 3 monitor on each server, each one sees only the logins that
reach it. Someone who spreads their attempts over the 3 servers gets 2 attempts per server,
6 in 10 minutes, without any server seeing 3. With more servers it gets worse. The first
Level 4 test shows this: 6 logins in 50 seconds, all `under`.

The rule itself does not change. What changes is where each user's last 3 login times are
kept: in one place that all servers share, instead of in each server's memory.

**Options considered.**

| Option | Why not, or why |
|---|---|
| Send each user to the same server (the load balancer routes by user) | The user is named in the request body. If the load balancer routes by something the client sends, such as a header, an attacker sends a different value each time and is spread over the servers anyway. A server that restarts, or a server added, moves users to another server, where their count starts from 0. |
| Each server asks the server that "owns" the user (chosen by a hash of the user id) | Correct, but it means building a small distributed system: which servers are up, what happens when the owner is down, retries. |
| One table in the app's Postgres | Every login attempt becomes a locked write on the main database, and the attacker decides how many there are. Old rows need a clean-up job. |
| **One shared Redis, running the Level 3 step as a script** (chosen) | Redis keeps data in memory (about 0.1 ms a check, measured below), runs a script with no other command in between, and deletes keys on its own after a set time. |

**How it works** ([src/SharedLoginMonitor.ts](src/SharedLoginMonitor.ts)).

- Each user has a Redis list with their last 3 login times, under the key
  `logins:3:600:<userId>`. The rule is part of the key, so servers with different rules
  (for example while a new limit is being rolled out) keep separate lists, and one cannot
  trim away the logins the other needs. The automated review found that; a test covers it.
- Each login runs one short Lua script in Redis: read the list, count the times within the
  window from the newest, add this login, keep only the last 3, and set the key to expire.
  It is the Level 3 step, line for line. It returns the count, and the server turns that
  into `under`, `crossed` or `still-over` with the same function as Level 3.
- **The answer is the more suspicious of two.** Every login is also counted on the server
  that received it, in its own Level 3 monitor. Redis has normally seen all of those logins
  and more, but not the ones this server recorded while Redis was failing. So the server
  answers with the more suspicious of Redis's answer and its own.
- **Two servers, same user, same moment.** Redis runs one script to the end before it starts
  the next, so one of them always sees the other's login. The test sends 6 logins for one
  user at the same moment from the 3 servers, 20 times; every time, exactly one is
  `crossed`. When I split the script into a read and a separate write, that test failed.
  This is the same problem as two task changes at the same moment in Problem 4, Level 3.
- **Forgetting users.** Every login sets the key to expire after the window plus 60 s,
  the same margin for late logins as in Level 3. When a user stops logging in, Redis
  deletes their key by itself, replacing Level 3's generations. The 60 s also matter for a
  window of 0, where an expiry of 0 would delete the key at once (a test checks this).
- **Clocks.** `at` comes from the server that received the login, and server clocks differ
  slightly. A login from a server whose clock is behind can look late. It is counted at
  the user's latest time, as in Level 3. If server clocks could not be trusted, the script
  could read Redis's own clock (`TIME`) instead of using `at`: one clock for all logins,
  so they would always be in order. Because Redis forgets keys by its own clock, `at` must
  be the real time in Unix seconds: replaying old logs through it would not work (Level 2
  is for that).
- **The Redis client.** The app should create it with `disableOfflineQueue: true`, so that
  while it is disconnected, commands fail at once instead of piling up, and with
  `commandOptions: { timeout }`, so that a command still waiting to be sent when Redis is
  slow is dropped. A command already sent still runs in Redis after the server stops
  waiting for it, which is right: it records a login that really happened.

**When Redis is down or slow.** There are two choices: refuse logins, or let them through.
Refusing everyone while a counter is down would lock out every real user, and anyone able
to overload Redis could cause that. So each server also records every login in its own
Level 3 monitor. If Redis fails, or does not answer within 50 ms, the server uses its own
answer. Logins keep working, attacks that land on one server are still caught, and every
failure is reported (`onRedisError`, which logs with `console.error` if the app gives
none) so that someone can be alerted. A system that must
never let a burst through could make the opposite choice.

**Larger scale.** One Redis handled about 80,000 checks a second here, and logins are a
small share of an app's requests. Beyond that, Redis Cluster spreads keys over several
nodes; each script touches only one key, so it works on a cluster unchanged. Redis becomes
something logins depend on, so in production it would have a replica that takes over when
it fails, with the per-server fallback covering the moments in between.

**Cost.** Each login does the same O(limit) work as Level 3, plus one round trip to Redis.
Redis holds `limit` numbers per user who logged in within the last window plus 60 s.

**Measured** (`npm run benchmark -w problems/p1-suspicious-logins -- 4`; Redis in Docker
and 3 connections standing for the servers, all on my laptop):

| Measured | Result |
|---|---:|
| 20,000 logins one at a time: median / 99th percentile / slowest | 108 µs / 0.26 ms / 2.2 ms |
| 300,000 logins, 3 servers with 100 waiting each | about 80,000 logins a second |

That is about 250 times slower than Level 3 in memory, and still small for a login
request: checking a password hash alone usually takes tens of milliseconds. Over a real
network between machines, the round trip would be longer. Other runs varied: a median up
to 164 µs, a 99th percentile up to 1 ms, the slowest call up to 14 ms, and 76,000 to
97,000 logins a second.

**Test cases** ([tests/SharedLoginMonitor.test.ts](tests/SharedLoginMonitor.test.ts);
3 Redis connections stand for the 3 servers; every key starts with a prefix unique to the
test run, and the keys are deleted afterwards):

| Case | Expected |
|---|---|
| A Level 3 monitor on each server, 6 logins in 50 s spread over them | all `under`: why Level 4 is needed |
| The same 6 logins with the shared monitor | `under`, `under`, `crossed`, `still-over` ×3 |
| 6 logins for one user at the same moment from the 3 servers, 20 times | exactly one `crossed` each time |
| 100 random streams, each login sent to a random server | every answer equals Level 3 on one server |
| 10 logins | Redis keeps only the last 3; the key expires in 660 s: the window plus 60 s |
| Two rules on the same user (5 and 2 in 600 s) | the 5th login under the first rule is `crossed`, though the other rule kept only 2 times |
| Redis fails for one login, then works again | the 3rd login is `crossed`: this server's own count fills the gap |
| A login 2 s late | counted at the user's latest time, as in Level 3 |
| Limit 2 in 0 s | as expected, and the key is not deleted at once |
| User ids that look like key syntax (`u:x`, `u x`, `{u}`) | kept apart |
| Redis refuses every call | this server's own count is used; each error is reported |
| Redis fails and the app gave no error handler | the error is logged |
| Redis never answers | this server's own count, after 20 ms (the timeout in the test) |

**Breaking it on purpose:**

| Mistake | Tests that failed |
|---|---|
| Reading and writing in two separate steps (not atomic) | 2: the same-moment test, and the timeout test (the extra read had no timeout) |
| A window that leaves out exactly 600 s | 2 |
| Keeping 2 times per user instead of 3 | 4 |
| No expiry | 2 |
| Expiry of exactly the window, without the 60 s | 2 |
| No late-login rule | 1 |
| No fallback when Redis fails | 4 |
| No timeout | 1 |
| One key for all rules | 1, the two-rules test |
| Redis's answer only, ignoring this server's own count | 1, the Redis-recovers test |
| Errors not logged when the app gives no handler | 1 |

## Going further

- **What to do when a user is flagged.** Not lock the account: then anyone could lock out
  any user by typing wrong passwords for them. Instead, while the answer is `crossed` or
  `still-over`, ask for a second factor or a CAPTCHA on that account and answer more
  slowly. On `crossed` only, alert once, and tell the real user that someone tried to log
  in to their account.
- **One attacker trying many users.** Someone trying one common password on thousands of
  accounts never reaches 3 logins on any one of them. The same monitor counts any key, so
  the app can also count by IP address: `` monitor.record(`ip:${ip}`, at) ``, with a higher
  limit, because many people can share one address.
- **Memory for users who never come back.** Level 3 forgets them a generation at a time;
  in Level 4, Redis deletes their key when it expires.
- **Many made-up user names.** Memory grows with the number of different user ids seen in
  the last few minutes, so someone sending logins for millions of made-up names could fill
  it. Two limits fix that, outside the monitor: count by IP address as well (above), and
  only record logins for accounts that exist, which the login code looks up anyway.
- **Logins out of order.** Level 3 and Level 4 count a late login at the user's latest
  time, and Level 4's shared store keeps logins nearly in order. Level 2 does not depend
  on order at all, so it can be run over the stored log to catch anything the live check
  missed.
