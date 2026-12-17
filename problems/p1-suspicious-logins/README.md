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
