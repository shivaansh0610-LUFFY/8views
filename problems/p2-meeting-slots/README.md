# Problem 2: First free meeting slot

Each person has a list of busy times for one day, as `{ start, end }` in minutes since
midnight (09:30 is 570). The working day is 09:00–18:00.

```bash
# from the repository root; nothing else needs to be running
npm test -w problems/p2-meeting-slots
```

**Assumptions** (for Levels 1–3; Level 4 takes real moments and time zones, and lists what
changes)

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
| 3. 500 people, fast; the slot where the most people are free | [src/earliestCommonSlot.ts](src/earliestCommonSlot.ts), [src/bestSlot.ts](src/bestSlot.ts) | [tests/bestSlot.test.ts](tests/bestSlot.test.ts) |
| 4. Time zones, each person's own working hours | [src/bestSlotAcrossTimeZones.ts](src/bestSlotAcrossTimeZones.ts), [src/timeZones.ts](src/timeZones.ts) | [tests/bestSlotAcrossTimeZones.test.ts](tests/bestSlotAcrossTimeZones.test.ts), [tests/timeZones.test.ts](tests/timeZones.test.ts) |
| Going further: breaks, the next 5 working days, preferred times | [src/withBreaks.ts](src/withBreaks.ts) | [tests/withBreaks.test.ts](tests/withBreaks.test.ts) |

Speed measurements: `npm run benchmark -w problems/p2-meeting-slots` (about 20 seconds).
The numbers below are from one run on my laptop (Node 22); they vary a little between runs.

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

*Level 3 changed how it works inside:* it now counts meetings per minute instead of
sorting, about 15 times faster for 500 people. It takes the same arguments and gives the
same answers, and every test below passes unchanged. This section describes the first
version, which Level 3 measures against.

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
  O(n log p), close to one sort of everything, with more code to get wrong.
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

**Breaking it on purpose** (the first version; the version Level 3 made is broken on
purpose there):

| Mistake | Tests that failed |
|---|---|
| A gap must be longer than d, not at least d | 7 |
| Only the first person's busy times | 9 |
| The latest gap that fits instead of the earliest | 5 |
| Returning the whole free block instead of d minutes | 9 |
| Allowing an empty list of people | 1 |
| Allowing a meeting of 0 minutes | 1 |

## Level 3: 500 people, fast; and the slot where the most people are free

```ts
const busyMorning = [{ start: 540, end: 840 }]; // 09:00–14:00
const busyAllDay = [{ start: 540, end: 1080 }];
bestSlot([busyMorning, busyAllDay, busyMorning], 60);
// { start: 840, end: 900, canAttend: [0, 2], cannotAttend: [1] }   14:00–15:00
```

### Making Level 2 fast

500 people with up to 30 busy blocks each is n = 15,000 blocks, and a working day is
m = 540 minutes. I measured four ways to find the earliest slot when everyone is free
(table below):

| Way | Cost | Steps for 500 people, 60 minutes | Measured, 500 people |
|---|---|---|---|
| Try every start minute against every block | O(m × n) | up to 481 × 15,000 = 7.2 million checks | 0.16–6 ms |
| Level 2's first version: sort all blocks | O(n log n) | about 15,000 × 14 = 210,000 comparisons | 0.13–1.9 ms |
| Count meetings per minute | O(n + m) | 15,000 additions, then 540 steps | 0.09–0.12 ms |

**Counting meetings per minute.** An array with one place per minute of the day: +1 where
a meeting starts and -1 where it ends. Adding it up from the left gives how many meetings
are going on at each minute. The first `d` minutes in a row with none is the slot. There is
no sort, because times are whole minutes and a working day has only 540 of them. About half
of the time left is checking the input.

So I changed `earliestCommonSlot` to count. It takes the same arguments and gives the same
answers: Level 2's tests, including the 3,000 random groups, pass unchanged.

**Cost now.** Time O(n + m) and memory O(m). It grows only with the number of blocks:
1.5 million blocks (50,000 people) take about 10 ms, against 255 ms for the sort.

**Why the others lose.**

- Trying every minute looks fast on random calendars (0.16 ms), because a clash usually
  turns up within the first few blocks it checks. Its worst case is a clash only at the end
  of the list: 6 ms for 500 people and 62 ms for 5,000, about 70 times slower than
  counting on the same calendars.
- The sort is fast when most blocks fall outside working hours, because they are cut away
  before sorting (0.13 ms). With meetings in working hours it is 15 to 25 times slower
  than counting, more so as the number of blocks grows.

**When counting would be the wrong choice.** If times were not whole minutes (seconds, or
any number), or the range were very long: a year of minutes is 525,600 places, which is
still fine, but a year of milliseconds is not. Then the sort, whose cost does not depend
on the range, would be better.

### The slot where the most people are free

`bestSlot` tries the everyone check above first. If no slot fits everyone, it counts
*people* instead of meetings. Meetings cannot be used for this: three meetings going on
could be three busy people, or one person with three meetings.

1. Each person's free blocks, from Level 1. One person's free blocks never overlap or touch,
   so a person is counted at most once for any start minute.
2. A free block from `f` to `g` lets its person start at any minute from `f` to `g - d`. So
   +1 at `f` and -1 just after `g - d`, in an array with one place per start minute.
3. Adding up from the left gives, for every start minute, how many people could come. The
   first largest total wins, so a tie goes to the earliest start.
4. One pass over everyone's free blocks then says who can come and who cannot.

It returns the slot, `canAttend` and `cannotAttend` (positions in the list of people, from
0). It returns `null` only when nobody at all is free for `d` minutes, including when `d`
is longer than the working day. A slot that nobody can come to is not a slot.

**Cost.** Time O(n log k + m) and memory O(n + m), where k is the most blocks one person
has (30): each person's blocks are sorted on their own, which is a little less work than
one sort of everything. When a slot fits everyone, only the O(n + m) check runs.

**Options considered.**

- *Try every start minute against every person:* O(m × n). 2.3–5.5 ms for 500 people and
  39–67 ms for 5,000, against 0.1–1 ms and 1–13 ms for `bestSlot`.
- *A sweep over the start and end points, sorted,* instead of an array of minutes:
  O(n log n), and it works with any times, not only whole minutes. More code for the same
  answer while times are whole minutes.
- *Give people weights,* so that the slot that suits the organizer wins over one that suits
  more other people. The task asks for the most people, so each person counts 1; with
  weights, step 2 would add the weight instead of 1.

**Measurements** (`npm run benchmark -w problems/p2-meeting-slots`, Node 22, my laptop).
Each person has 30 meetings of 15–60 minutes starting on a quarter hour; the meeting is
60 minutes; each time is the median of the runs, after warming up.

| People | Calendars | Answer | Everyone: try every minute | Everyone: sort (Level 2 at first) | Everyone: count (`earliestCommonSlot` now) | Most people: `bestSlot` | Most people: try every minute |
|---:|---|---|---:|---:|---:|---:|---:|
| 500 | random, 09:00–18:00 | 18 can come, 17:00 | 160 µs | 1.94 ms | 121 µs | 963 µs | 2.54 ms |
| 500 | random, 09:00–17:00 | everyone, 17:00 | 215 µs | 1.68 ms | 113 µs | 118 µs | 2.28 ms |
| 500 | only the last person busy, 09:00–17:00 | everyone, 17:00 | 5.95 ms | 129 µs | 88 µs | 91 µs | 5.45 ms |
| 5,000 | random, 09:00–18:00 | 123 can come, 17:00 | 1.68 ms | 21 ms | 1.48 ms | 13 ms | 39 ms |
| 5,000 | random, 09:00–17:00 | everyone, 17:00 | 1.92 ms | 21 ms | 1.02 ms | 1.04 ms | 40 ms |
| 5,000 | only the last person busy, 09:00–17:00 | everyone, 17:00 | 62 ms | 1.66 ms | 908 µs | 933 µs | 67 ms |
| 50,000 | random, 09:00–18:00 | 1,251 can come, 17:00 | not run | 255 ms | 11 ms | 110 ms | not run |
| 50,000 | random, 09:00–17:00 | everyone, 17:00 | not run | 256 ms | 10 ms | 11 ms | not run |
| 50,000 | only the last person busy, 09:00–17:00 | everyone, 17:00 | not run | 22 ms | 10 ms | 18 ms | not run |

The benchmark also checks that all the ways give the same answer on every input.

My first counting version spent more time checking the input than searching: it built an
error name such as `people[3][12]` for every block, even when nothing was wrong. It now
builds the name only for a wrong block, which made `earliestCommonSlot` about three times
faster for 500 people.

**Test cases** ([tests/bestSlot.test.ts](tests/bestSlot.test.ts)):

| Case | Expected |
|---|---|
| A slot fits everyone | the Level 2 slot; everyone in `canAttend` |
| No slot fits everyone (the example above) | 14:00, people 0 and 2 can come, 1 cannot |
| An early slot for 1 person, a later one for 2 | the later one |
| Two slots with 1 person each | the earlier one |
| One person with four free blocks of an hour or more, another free for one of those hours | both, at that hour; with 61 minutes, only the first person |
| A gap exactly d long, at the end of the day | 17:00–18:00; with d + 1, `null` |
| Nobody free; d longer than the day; the whole day | `null`, `null`, 09:00–18:00 |
| The caller's lists | not changed |
| Wrong input | the same errors as Level 2 |
| Random groups: 3,000 groups of 1–8 people with 0–10 blocks each | same as trying every start minute and checking every person; agrees with Level 2 on whether everyone can come and when; the counting of people gives the same answer on its own, without the everyone check. 910 fit everyone, 1,562 fit some, 528 fit nobody |
| Large input: 500 people × 30 blocks | 17:00, the 400 people not busy until 18:00, same as the slow check |
| The counting on its own (`mostPeopleFree`) | works on any range, and with a free block that lasts until the end of it |

**Breaking it on purpose:**

| Mistake | Tests that failed |
|---|---|
| *`earliestCommonSlot`, counting:* not cutting meetings to the working day | 3 |
| Cutting only the start of a meeting to the working day | 3 |
| A gap must be longer than d, not at least d | 8 |
| A busy minute counted as free (`freeSince = minute`) | 14 |
| The -1 one minute late (the minute a meeting ends counted as busy) | 13 |
| The last minute of the day never looked at | 4 |
| *`bestSlot`:* a tie goes to the latest start | 6 |
| The latest start of each free block left out | 5 |
| Free blocks exactly d long skipped | 5 |
| The last start minute of the day never tried | 4 |
| A slot nobody can come to instead of `null` | 3 |
| `canAttend` only when a free block starts before the slot (not at its start) | 8 |
| Each busy block on its own instead of each person's free time | 4 |
| Skipping the everyone check | 0: the answers stay right, only slower. Nothing can catch it except the time it takes. |

## Level 4: time zones, and each person's own working hours

```ts
const nineToSix = { start: 540, end: 1080 };
const newYork = { timeZone: 'America/New_York', workingHours: nineToSix, busy: [] };
const london = {
  timeZone: 'Europe/London',
  workingHours: nineToSix,
  busy: [{ start: new Date('2026-03-16T13:00:00Z'), end: new Date('2026-03-16T14:00:00Z') }],
};
bestSlotAcrossTimeZones([newYork, london], 60, localDay('Europe/London', '2026-03-16'));
// { start: 2026-03-16T14:00:00Z, end: 2026-03-16T15:00:00Z, canAttend: [0, 1], cannotAttend: [] }
```

A person is `{ timeZone, workingHours, workingDays?, busy }`. The answer is the same as in
Level 3, with real moments (`Date`s) instead of minutes since midnight.

### What changes

1. **A clock time no longer names one moment.** 570 minutes after midnight is 09:30 in New
   York but 14:30 in London. So busy times become real moments (`Date`s, as a calendar
   service gives them, with their offset). Only working hours stay clock times, together
   with the person's time zone: an IANA name such as `Asia/Kolkata`, not a fixed offset.
2. **The search range is real time too**, not 09:00–18:00: for example the organizer's day,
   `localDay('Europe/London', '2026-03-16')`, or the next week. Each person's working hours
   are turned into moments for every one of *their* local days that touches the range: one
   day in London touches two days in Tokyo.
3. **Offsets change during the year, on different dates in different countries.** The
   United States changed its clocks on 8 March 2026 and the United Kingdom on 29 March. For
   those three weeks New York is 4 hours behind London instead of 5, and the hours they
   share are 13:00–18:00 UTC instead of 14:00–18:00. So the offset is looked up for each
   date, with the time zone database built into JavaScript (`Intl`), and never stored.
4. **On the days clocks change, some clock times never happen and some happen twice.**
   02:30 never happens in New York on 8 March 2026; 01:30 happens twice on 1 November. I
   follow the calendar standard, RFC 5545: a time that happens twice means the first one,
   and a time that never happens is read with the offset from before the jump, so 02:30
   becomes 03:30. Such a day is 23 or 25 hours long, and a night shift that night is an
   hour shorter or longer.
5. **Weekdays are local.** Friday afternoon in New York is already Saturday morning in
   Sydney. Each person has working days (Monday to Friday unless given), counted on their
   own calendar.
6. **Working hours can cross midnight**, such as 22:00–06:00. They belong to the day they
   start, so a Monday night shift runs into Tuesday morning.
7. **Offsets are not always whole hours**: India is +5:30, Nepal +5:45, Newfoundland -3:30.
   Minutes still work, because every offset in use today is a whole number of minutes.
8. **Often nobody's hours meet at all.** 09:00–18:00 in New York and in Bengaluru never
   overlap. So the "most people" answer from Level 3 matters more here, with who cannot
   come.

### What stays the same

Level 3's counting (`mostPeopleFree`), unchanged. Minutes are counted from the start of the
range instead of from midnight. Each person's free time is the time they work minus their
busy times, found with Level 1 over the whole range; then the same +1 and -1 for each
possible start minute.

Moments are rounded to whole minutes, always towards less free time: busy times outwards
and working hours inwards. So rounding can never make someone look free when they are not.
The range starts at its first whole minute, so a range that starts "now" gives meetings on
whole minutes.

**Cost.** Time O(n log k + p × d + m), for n busy blocks, k the most one person has, p
people, d days in the range and m minutes in the range (1,440 for a day, 10,080 for a
week). Memory O(n + p × d + m). The range is at most 31 days.

Looking up an offset is the slow part: each lookup formats a date with `Intl`, which takes
microseconds. My first version did it for every person, and 500 people took 23 ms for a
day. People in the same time zone with the same hours and working days are at work at the
same moments, so now that is worked out once for all of them: 3.2 ms.

**Options considered.**

- *A fixed offset for each person* (+05:30). Simple, and wrong for half the year for
  anyone with daylight saving time. It is the mistake most worth testing for: 10 tests fail
  when I make it on purpose.
- *A date library* (Luxon, date-fns-tz; or `Temporal`, built into JavaScript once Node has
  it). It would turn local times into moments for me. With `Intl` it is about 40 lines,
  and writing them made me decide the clock-change rules myself and test them. In a
  product I would use `Temporal`: its `disambiguation: 'compatible'` is the same rule as
  mine.
- *Turn everyone's hours into the organizer's local minutes* and run Level 3 as it is. This
  breaks on days that are 23 or 25 hours long, and when someone's working day falls on the
  organizer's previous or next date.

**Measurements** (`npm run benchmark -w problems/p2-meeting-slots -- 4`). People in ten
time zones work 09:00–18:00 in their own zone, Monday to Friday, with 30 meetings of 15–60
minutes each; a 30-minute meeting.

| People | Range | Answer | Time |
|---:|---|---|---:|
| 5 | Monday 9 March 2026 in London | 3 can come, 17:15 UTC | 288 µs |
| 5 | the week from that Monday | 3 can come, Monday 08:30 UTC | 596 µs |
| 500 | Monday 9 March 2026 in London | 96 can come, 08:00 UTC | 3.15 ms |
| 500 | the week from that Monday | 235 can come, Thursday 09:00 UTC | 4.15 ms |
| 5,000 | Monday 9 March 2026 in London | 861 can come, 09:30 UTC | 28 ms |
| 5,000 | the week from that Monday | 2,188 can come, Tuesday 09:15 UTC | 31 ms |

**Test cases** ([tests/bestSlotAcrossTimeZones.test.ts](tests/bestSlotAcrossTimeZones.test.ts),
[tests/timeZones.test.ts](tests/timeZones.test.ts)):

| Case | Expected |
|---|---|
| New York and London on 2 March, 16 March and 30 March 2026 | shared hours 14:00–18:00, 13:00–18:00, 13:00–17:00 UTC; one minute longer gives one person |
| Kolkata (+5:30) and Kathmandu (+5:45) | 525 minutes shared, from 03:30 UTC; 526 gives Kathmandu alone, from 03:15 |
| New York and Bengaluru | never together: the earliest slot for one of them, and who |
| Friday in New York, Saturday in Sydney | Sydney alone; with Saturdays, both at 22:00 UTC; two Sydney people with different days |
| Auckland on Monday while UTC is on Sunday | Auckland's Monday is found |
| Night shift 22:00–06:00 | counted on the day it starts; a range that starts during it |
| Night shift on the nights clocks change in New York | 7 hours in March, 9 in November |
| Working hours starting at 02:30 on 8 March in New York | start at 03:30 EDT |
| A busy time with seconds; a range that starts mid-minute | rounded to less free time; meetings on whole minutes |
| A week from a busy Friday | Monday, not the weekend |
| Nobody free: too long, a Saturday, a 30-minute range, no working days | `null` |
| Wrong input | an error naming it: no people, `people[1].timeZone`, `workingHours` (equal, 1440, 540.5), `workingDays` (7), `busy` (not a list, an invalid `Date`, ending before it starts), the meeting length, the range (backwards, over 31 days) |
| Changing `MONDAY_TO_FRIDAY` | refused: it is frozen |
| 1,000 random groups, everyone in UTC working 09:00–18:00 | the same as Level 3 |
| 150 random groups of 1–4 people in 13 time zones, over ranges of 1 hour to 2 days around this year's clock changes | the same as reading each person's clock and weekday with `Intl` for every minute of the range (26 fit everyone, 88 some, 36 nobody) |
| Local time to moment: normal, +5:30, +5:45, -3:30, 24:00 | as worked out by hand |
| Times that never happen (New York, London, Lord Howe Island's 30-minute change) | the offset from before the jump |
| Times that happen twice (the same three places) | the first |
| 3,000 random moments, many near clock changes, turned into a local clock time and back | the same moment, or the first one with the same clock time (26 of them) |
| `localDay` | 24 hours, or 23, 25 and 23.5 on the days clocks change |
| An unknown zone, a date that does not exist (`2026-02-29`), wrong minutes | error |

The minute-by-minute check reads each person's clock at each minute ("is it a working day,
and between 09:00 and 18:00?"), so it knows nothing about offsets or about turning a local
time into a moment. It agrees with the real code whenever working hours start and end at a
time that happens exactly once that day, so the random people's hours avoid 00:00–04:00,
when clocks change. Hours inside a clock change have their own hand-written tests.

**Breaking it on purpose:**

| Mistake | Tests that failed |
|---|---|
| One offset per time zone all year (January's) | 10 |
| The offset looked up once, at the clock time read as UTC, with no check | 6 |
| A time that happens twice: the second, not the first | 2 |
| A time that never happens: the offset from after the jump | 2 |
| Counting UTC days instead of each person's local days | 2 |
| Not starting from the local day before the range (night shifts begun then) | 2 |
| Night shifts ending on the day they start | 3 |
| Busy times rounded inwards | 2 |
| The range start not rounded to a whole minute | 1 |
| Working days ignored | 5 |
| Busy times ignored | 4 |
| Working times shared by everyone in the same time zone (with different hours) | 3 |
| Working times shared when only the working days differ | 1, the two Sydney people. Before I added that test, this mistake passed every test. |

## Going further

- **A meeting on any of the next 5 working days.** Level 4 already does this: give it a range
  of a week. Weekends are skipped in each person's own time zone, and the earliest slot
  comes first, so a full Friday moves the meeting to Monday (tested). The range can be up to
  31 days; the count has one place per minute of it.
- **Breaks between meetings** ([src/withBreaks.ts](src/withBreaks.ts)). `withBreaks(busy, 10)`
  makes each busy block 10 minutes longer at both ends, for the people who want breaks;
  then search as usual. 09:00 and 18:00 do not move, because only meetings need a gap
  ([tests](tests/withBreaks.test.ts): a meeting that fitted no longer does, breaks for one
  person only, the edges of the day and midnight). In Level 4 the same works on `Date`s.
- **Preferred times** (explained, not built). Give each start minute a second number in
  Level 3's count, such as how many people prefer that time, or how far it is from 11:00.
  Among the starts with the most people, take the best second number, then the earliest.
  It stays O(n + m). Whether one more person is worth a less liked time is a product
  decision, so the most people still comes first.
