# Problem 2: First free meeting slot

Each person has a list of busy times for one day, as `{ start, end }` in minutes since
midnight (09:30 is 570). The working day is 09:00–18:00.

```bash
# from the repository root; nothing else needs to be running
npm test -w problems/p2-meeting-slots
```

**Assumptions**

- A block runs from `start` up to but not including `end`. A meeting from 09:00 to 10:00
  is `{ start: 540, end: 600 }`: the person is busy at 09:59 and free again at 10:00, so
  another meeting can start at 10:00.
- Times are whole minutes from 0 to 1440 (midnight to midnight), and a block does not end
  before it starts. Anything else (`NaN`, 9.5, -1, 1441, a missing field, `start > end`) is
  refused with an error that names the block, such as `people[2][5]`. A wrong time
  would otherwise give a wrong answer without any error: `NaN` makes every comparison false.
- A busy block 0 minutes long (`start == end`) is allowed and blocks nothing.
- Busy times outside 09:00–18:00 are allowed and ignored; a block that crosses 09:00 or
  18:00 counts only inside the working day.
- Free blocks are never 0 minutes long: two meetings that touch (10:00–11:00 and
  11:00–12:00) leave no free time between them.
- A meeting length `d` is a whole number of minutes, at least 1.
- A meeting needs at least one person. An empty list of people is refused: it is almost
  certainly a mistake by the caller, and answering "09:00" would hide it.

| Level | Code | Tests |
|---|---|---|
| 1. One person's free blocks | [src/freeBlocks.ts](src/freeBlocks.ts) | [tests/freeBlocks.test.ts](tests/freeBlocks.test.ts) |
| 2. Earliest slot when everyone is free | [src/earliestCommonSlot.ts](src/earliestCommonSlot.ts) | [tests/earliestCommonSlot.test.ts](tests/earliestCommonSlot.test.ts) |

## Level 1: one person's free blocks

```ts
freeBlocks([{ start: 600, end: 660 }, { start: 630, end: 720 }]);
// [{ start: 540, end: 600 }, { start: 720, end: 1080 }]   09:00–10:00 and 12:00–18:00
```

**Idea.** Cut each busy block to the working day, sort the blocks by start time, and walk
through them with a pointer `freeFrom`: everything before it is busy or already returned.
A block that starts after `freeFrom` leaves a gap, which is free time. Then `freeFrom`
moves to the end of the block, but never backwards: a short meeting inside a longer one
(10:30–11:00 inside 10:00–14:00) must not make 11:00–14:00 look free. That one line is the
usual mistake with this problem, and has its own test. What is left after the last block,
up to 18:00, is free too.

**Cost.** Time O(n log n) and memory O(n), for n busy blocks. Sorting is the cost; the walk
is one pass. The sort works on a copy, so the caller's list is not reordered.

**Options considered.**

- *Mark every minute.* An array of 1,440 minutes, mark the busy ones, then read off the
  free runs. Simple, and with whole minutes it is correct, but it costs the total length of
  all meetings rather than the number of meetings. I use it as the slow, obviously correct
  check in the tests.
- *Merge first, then take the gaps.* Merging overlapping blocks into a new list and then
  reading the gaps between them is the same idea in two passes. Keeping only `freeFrom`
  does both at once and needs no second list.
- *Count busy people per minute* (add 1 where a meeting starts, take 1 where it ends) needs
  no sort at all. With one person it gains nothing; it comes back in Level 3, where it does.

**Test cases** ([tests/freeBlocks.test.ts](tests/freeBlocks.test.ts)):

| Case | Busy | Expected free |
|---|---|---|
| No meetings | `[]` | 09:00–18:00 |
| Busy all day | 09:00–18:00, or 00:00–24:00 | nothing |
| One meeting | 12:00–13:00 | 09:00–12:00, 13:00–18:00 |
| Meeting at 09:00 or ending at 18:00 | 09:00–10:00 / 17:00–18:00 | no 0-minute block at the edge |
| Any order | 15:00, 10:00, 12:30 meetings | free blocks earliest first |
| Overlapping | 10:00–11:30, 11:00–12:00 | 09:00–10:00, 12:00–18:00 |
| One inside another | 10:00–14:00, 10:30–11:00 | 09:00–10:00, 14:00–18:00 |
| Touching / 1 minute apart | 10:00–11:00, 11:00–12:00 / 11:01–12:00 | no gap / an 11:00–11:01 gap |
| Outside working hours | 07:00–08:00, 00:00–09:00, 18:00–24:00 | ignored |
| Crossing 09:00 or 18:00 | 08:00–10:00, 17:30–20:00 | 10:00–17:30 |
| 0 minutes long, repeated | 12:00–12:00; 12:00–13:00 three times | ignored; counted once |
| The caller's list | any | not changed |
| Another working day | 00:00–24:00; an empty day | as expected |
| Not whole minutes of one day | `start > end`, `NaN`, `Infinity`, 540.5, -1, 1441, `'540'`, missing `end`, `null`, not a list | error naming `busy[i]` |
| A caller changes `WORKING_DAY` | | refused (it is frozen), and the default still applies |
| Random lists | 3,000 lists of 0–12 blocks, compared with marking every minute | same answer every time |
| Large input | 1,000,000 one-minute meetings that leave three known gaps | exactly those gaps |

The random lists use a seeded generator, so a failure can be repeated exactly. 30% of the
block starts fall on an edge (midnight, or 09:00 and 18:00 and one minute either side), and
70% of the lengths come from a short list (0, 1, 2, 15, 30, 59, 60, 61, 90, 120, 300), so
blocks often touch, nest, or stop exactly at the edges. The
test also checks that the lists are not almost all empty or all busy (between 30 and 1,000
of each); otherwise agreeing with the slow check would prove little.

**Breaking it on purpose.** I made deliberate mistakes to see whether the tests catch them:

| Mistake | Tests that failed |
|---|---|
| `freeFrom = block.end` instead of the larger of the two (a meeting inside another) | 2 |
| No sort | 3 |
| A gap when `block.start >= freeFrom` (gives 0-minute free blocks) | 6 |
| Not cutting blocks to the working day | 2 |
| Keeping 0-minute busy blocks (they split a free block in two) | 2 |
| Sorting the caller's list instead of a copy | 1 |

## Level 2: the earliest slot when everyone is free

```ts
const alice = [{ start: 540, end: 600 }, { start: 780, end: 840 }]; // 09:00–10:00, 13:00–14:00
const bob = [{ start: 600, end: 690 }, { start: 900, end: 960 }];   // 10:00–11:30, 15:00–16:00
earliestCommonSlot([alice, bob], 60); // { start: 690, end: 750 }   11:30–12:30
earliestCommonSlot([alice, bob], 91); // { start: 960, end: 1051 }  16:00–17:31
earliestCommonSlot([alice, bob], 541); // null: longer than the working day
```

**Idea.** Everyone is free exactly when nobody is busy. So all the busy blocks of all the
people go into one list, Level 1 finds the free blocks of that list, and the first one that
is at least `d` minutes long holds the slot. The slot starts where that free block starts.

**What it returns.** The meeting itself: `{ start, end: start + d }`. When there is no slot
it returns `null`, and nothing else: never a shorter slot, or one outside working hours.
The return type is `Interval | null`, so TypeScript makes every caller deal with the
`null`. The whole free block that the slot sits in is what Level 1 returns, if a caller
wants to know how long everyone stays free.

**Cost.** Time O(n log n) and memory O(n), for n busy blocks of all people together: one
sort of all of them. Measured on 500 people in Level 3.

**Options considered.**

- *Find each person's free blocks, then intersect the lists.* Intersecting two sorted lists
  is one pass. But one person at a time, the running result can grow to n blocks, so p
  people cost O(n × p). Pairing the lists up as merge sort does brings that down to
  O(n log p), close to one sort of everything, with more code to get wrong. Level 3
  measures whether speed matters here at all.
- *Try every start minute* and check every minute of the slot for every person. Clearly
  correct, so I use it as the slow check in the tests, but it costs O(minutes in the day ×
  d) after marking the busy minutes.

**Test cases** ([tests/earliestCommonSlot.test.ts](tests/earliestCommonSlot.test.ts)):

| Case | Busy | d | Expected |
|---|---|---|---|
| Two people | the example above | 60 / 90 / 91 | 11:30 / 11:30 (all 90 minutes) / 16:00 |
| Nobody busy at 09:00 | one meeting at 12:00 | 30 | 09:00 |
| Gap exactly d | 09:00–10:00 and 10:45–18:00 | 45 / 46 | 10:00 / `null` |
| Slot ending at 18:00 | 09:00–17:00 | 60 / 61 | 17:00–18:00 / `null` |
| Skips a gap that is too short | free 20, then 30 minutes, then the afternoon | 20 / 21 / 31 | each takes the right gap |
| Each free for an hour, but not together | Alice free 10:00–11:00, Bob 10:30–11:30 | 30 / 31 | 10:30 / `null` |
| Touching meetings | 09:00–10:00 and 10:00–11:00 | 1 | 11:00 |
| Whole working day | nobody busy | 540 / 541 / 100,000 | 09:00–18:00 / `null` / `null` |
| No slot at all | busy all day; or halves 09:00–13:30 and 13:30–18:00 | 1 | `null` |
| Any order, overlapping, outside hours | | 60 | as expected |
| Someone with no meetings | | 60 | does not limit the slot |
| The caller's lists | | | not changed |
| Another working day | 00:00–24:00 | 60 | 07:00 |
| Wrong input | no people; `people[1][1]` ending before it starts; a person that is not a list | | error naming it |
| Wrong length | 0, -30, 1.5, `NaN`, `Infinity` | | error |
| Random groups | 3,000 groups of 1–6 people with 0–8 blocks each, d often 1, 15, 30, 45, 60, 90, 120, 240, 540 or 541 | | same as trying every start minute; 1,363 have a slot and 1,637 do not |
| Large input | 500 people × 30 blocks, everyone busy 09:00–15:00 and one person until 15:20 | 60 | 15:20, same as the slow check |

**Breaking it on purpose:**

| Mistake | Tests that failed |
|---|---|
| A gap must be longer than d, not at least d | 7 |
| Only the first person's busy times | 9 |
| The latest gap that fits instead of the earliest | 5 |
| Returning the whole free block instead of d minutes | 9 |
| Allowing an empty list of people | 1 |
| Allowing a meeting of 0 minutes | 1 |
