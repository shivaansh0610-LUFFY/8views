# Problem 2: First free meeting slot

```bash
npm test -w problems/p2-meeting-slots   # from the repository root
```

Busy times are `{ start, end }` in minutes since midnight (09:30 is 570). The working day
is 09:00–18:00.

**Assumptions**

- A block runs from `start` up to but not including `end`: 09:00–10:00 is busy at 09:59 and
  free at 10:00, so another meeting can start at 10:00. Touching meetings leave no gap.
- Times are whole minutes from 0 to 1440 and a block does not end before it starts.
  Anything else (`NaN`, 9.5, -1, `start > end`) is refused with an error naming the block,
  such as `people[2][5]`.
- Busy times outside 09:00–18:00 are ignored; a block crossing 09:00 or 18:00 is cut.
- The meeting length is a whole number of minutes, at least 1. An empty list of people is
  refused. "No slot" is `null`.

| Level | Code | Time | Memory |
|---|---|---|---|
| 1. One person's free blocks | [src/freeBlocks.ts](src/freeBlocks.ts) | O(n log n) | O(n) |
| 2. Earliest slot when everyone is free | [src/earliestCommonSlot.ts](src/earliestCommonSlot.ts) | O(n log n) | O(n) |
| 3. Slot where the most people are free | [src/bestSlot.ts](src/bestSlot.ts) | O(n log k + m) | O(n + m) |
| 4. Time zones | explained below | | |

n is the number of busy blocks (all people together), k the most blocks one person has,
and m = 540, the minutes in the working day.

## Level 1: one person's free blocks

Cut each block to 09:00–18:00, sort by start, then walk through them keeping `freeFrom`,
the first minute that is not yet busy or returned. A block starting after `freeFrom`
leaves a gap: that is a free block. Then `freeFrom = max(freeFrom, block.end)`; the `max`
matters when a short meeting sits inside a longer one. Sorting is the cost: O(n log n).

**Tests:** no meetings; busy all day; any order; overlapping; a meeting inside another;
touching meetings; meetings at 09:00 and 18:00; outside working hours; 0-minute meetings;
the caller's list not changed; bad blocks refused; 3,000 random lists checked against a
slow version that marks every minute.

## Level 2: earliest slot when everyone is free

Everyone is free exactly when nobody is busy. So put all busy blocks into one list, run
Level 1 on it, and take the first free block that is at least `d` minutes long.

I also considered intersecting each person's free blocks one person at a time. It gives
the same answer but needs more code, and merging all blocks reuses Level 1 directly.

**Tests:** the earliest slot; a gap exactly `d` long (fits) and one minute shorter (does
not); each person free long enough but not at the same time; a slot ending exactly at
18:00; `d` longer than the day; no slot at all; bad input refused; 3,000 random groups
against a slow version that tries every start minute.

## Level 3: 500 people, and the slot where the most people are free

**Fast.** 500 people × 30 blocks is n = 15,000. Level 2 sorts them once: O(n log n), about
15,000 × 14 comparisons. Trying every start minute and checking every block instead would
be about 540 × 15,000 = 8 million checks. The 500-person test runs in a few milliseconds.

**Most people.** A free block from `f` to `g` lets its person start the meeting at any
minute from `f` to `g − d`. So I keep an array with one place per start minute, add +1 at
`f` and −1 just after `g − d`, then add it up from the left: the total at each minute is
how many people could start a meeting there. The first largest total is the answer (only
a strictly larger total replaces it, so ties keep the earliest). The result says who can
and cannot come.

When a slot fits everyone, the most people is everyone, so this gives the same slot as
Level 2 (a random test checks that). Each person's blocks are sorted on their own:
O(n log k), plus O(m) for the array.

**Tests:** same slot as Level 2 when everyone fits; most people when nobody fits all; a
later slot with more people beats an earlier one with fewer; ties take the earliest; each
person counted once; `null` only when nobody is free that long; 3,000 random groups against
a slow version; 500 people with 30 blocks each.

## Level 4: time zones and each person's own working hours

What changes:

1. **Minutes since midnight no longer name one moment.** 09:30 in New York is 14:30 in
   London. So busy times become real moments (UTC timestamps), and each person gets an
   IANA time zone such as `Asia/Kolkata`, not a fixed offset like +05:30.
2. **Each person's working hours are turned into UTC for the day being searched.** Then
   their free time is "working hours minus busy times", exactly Level 1, and the counting
   from Level 3 works unchanged over a range in UTC minutes instead of 09:00–18:00.
3. **Offsets change with daylight saving, on different dates in different countries.**
   The US and UK change clocks three weeks apart, so the offset must be looked up for each
   date (with `Intl` or a library), never stored.
4. **Working hours can cross midnight** (22:00–06:00) and **weekdays are local**: Friday
   evening in New York is already Saturday in Sydney.
5. **Often nobody's hours overlap at all** (New York and Bengaluru), so the "most people"
   answer from Level 3 becomes the useful one.

## Going further

- **Breaks between meetings:** make each busy block a few minutes longer at both ends
  before searching.
- **Any of the next 5 working days:** run the search for each day in order and return the
  first slot found.
- **Preferred times:** among the start minutes with the most people, choose the one most
  people prefer instead of the earliest.
