# Problem 1: Suspicious logins

Every login is `{ userId, at }`, with `at` in seconds. Many logins by one user in a short
time can mean someone is guessing the password.

```bash
# from the repository root; no database needed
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

Speed measurements: `npm run benchmark -w problems/p1-suspicious-logins` (about 30 seconds,
most of it the slow method it is compared with). The numbers below are from my laptop
(Node 22).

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
| Compare every login with every other | O(n²) | What the task asks to beat. At 32,000 logins it takes 6.6 s (table below). |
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

**Measured** (median of several runs; 10 logins per user, gaps of 0 to 20 minutes, random
order; the two methods are checked to find the same users):

| Logins | Compare every pair, O(n²) | Group by user and sort, O(n log n) |
|---:|---:|---:|
| 2,000 | 12 ms | 0.23 ms |
| 8,000 | 270 ms | 0.66 ms |
| 32,000 | 6,608 ms | 3.0 ms |
| 1,000,000 | too slow to run | 259 ms |
| 4,000,000 | too slow to run | 1,814 ms |

Comparing every pair is O(n²), so 4 times the logins should take 16 times as long; here it
took 22 to 25 times as long. Grouping and sorting is about 2,000 times faster already at
32,000 logins. From 1 to 4 million logins it takes 7 times as long, more than n log n
alone would explain. My guess is that memory is the cause (4 million login objects and
their grouped copies), but I have not measured that.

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
