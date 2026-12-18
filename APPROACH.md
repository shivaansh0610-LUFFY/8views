# Approach

I did Problem 4 and Problems 1 and 2. I did not attempt Problem 3: the brief says depth on two
problems beats a shallow pass over four.

## For each problem you attempted

### Problem 4: Client and task tracker

- How I understood it (in my own words, including any assumptions I made):
  An agency keeps its clients and their tasks in one place. The forms are the easy part. The
  real work is a list that stays fast at 50,000 clients, two agencies sharing one database
  without ever seeing each other's data, and dependency rules that hold even when two
  requests arrive at the same moment.
  Assumptions:
  - Archiving hides a client but keeps it in the database. An archived client and its tasks
    answer 404.
  - A due date is a plain date with no time zone, so "today" is the browser's date.
  - A task can only depend on tasks of the same client.
  - The dependency rule works in both directions: a task cannot start, or be marked done,
    while a task it needs is not done; and a done task cannot be reopened while a task that
    needs it has started. Otherwise the rule could be broken by going backwards.

- Options I considered, and why I picked this one:
  - **Pagination: `OFFSET` or a cursor.** `OFFSET 25000` reads 25,000 rows and throws them
    away, so later pages get slower. A cursor ("the 20 clients after this one") costs the same
    on every page, and a client added meanwhile cannot shift the next page. I picked the
    cursor. The price is no page numbers, so the UI has a "Load more" button.
  - **Indexes.** One on `(agency_id, lower(name), id)` for clients that are not archived: it
    matches the list's filter and order exactly, so Postgres reads 21 entries and stops.
    `id` breaks ties between equal names, so a page never skips or repeats a client. A
    trigram index for search, because a normal index cannot help `name ILIKE '%ocean%'`.
  - **Login: JWT or sessions in the database.** I picked sessions, so logging out really ends
    the session. Passwords are hashed with scrypt; the cookie is `HttpOnly`, and only a hash
    of the session token is stored.
  - **Another agency's id answers 404, not 403.** A 403 would tell an attacker the id exists.
  - **Two requests at the same moment.** "A needs B" and "B needs A" could each check, find no
    loop, and both save. So each change first locks the client's row (`SELECT … FOR
    UPDATE`); the second request waits and sees the first one's result.
  - **Level 4.** From the brief's options I chose a dashboard of overdue tasks per client. It
    is the only option that helps the agency itself ("which clients are we letting down, and
    what is blocking them?"), and it uses every earlier level. Docker and speed measurements
    were already part of Levels 1 and 2.
  - **Where the rules live.** Routes only handle HTTP. Business rules are in `services/`,
    input checks in `schemas/` (zod), and all SQL in `repos/`, where every query is filtered
    by the logged-in user's agency.

- How far I got (which level) and what stopped me:
  All four levels. Not done: rate limiting login attempts, password reset, user roles and a
  live deployment.

- How I checked it works (tests, tricky inputs I tried):
  - 198 API tests against a real Postgres database, and 20 web tests.
  - **Isolation:** agency B sends every request with agency A's real ids and must get exactly
    the answer it gets for an id that does not exist.
  - **Tricky inputs:** blank names, 30 February, ids like `abc` and `-1`, unknown fields,
    equal names at a page boundary, accented names and a tampered cursor.
  - **Dependencies:** a direct loop, a longer loop (the error names every task in it), a
    diamond (two tasks needing the same task is not a loop), a chain of 100,000 tasks, blocked
    starts, and two conflicting changes sent at the same moment.
  - **Overdue:** due today is not late; done is not late; a leap day and a year end; ties in
    the order across pages; the server's tests run in India's time zone, where its date
    differs from UTC's.
  - **Speed:** 2 agencies × 50,000 clients, timed with `EXPLAIN ANALYZE` (table in the
    README). The first page went from 11.3 ms to 0.02 ms, and a page deep in the list from
    15.6 ms to 0.02 ms.

- Cost (Big-O) and where it would break at large scale:
  - A page of the client list reads about 21 index entries however deep it is: about
    O(log n + page size). `OFFSET` would cost O(offset + page size).
  - The loop check is a depth-first search: O(tasks + links) of one client.
  - The overdue dashboard reads every overdue task: about 30 ms at 50,000 clients. It grows
    with the number of overdue tasks; if that became slow I would keep a small table of
    overdue counts per client, updated whenever a task changes.
  - Breaks first: searches of 1–2 letters cannot use the trigram index (about 24 ms, reading
    every client), and login attempts are not rate limited.

### Problem 1: Suspicious logins

- How I understood it (in my own words, including any assumptions I made):
  Find a user who logs in 3 times within 600 seconds. Logins exactly 600 s apart still count.
  The limit and the window are settings (`BurstRule`).
  Assumptions:
  - Every login attempt counts, failed or not: someone guessing passwords mostly fails.
  - `NaN` and `Infinity` are refused. `NaN` makes every comparison false, so it would hide a
    burst without any error.
  - In Level 3, live logins arrive in time order.

- Options I considered, and why I picked this one:
  - **Level 1:** compare every pair, O(n²), or check each 3 logins in a row, O(n). In a sorted
    list, if any 3 logins fit in 600 s, the 3 in a row starting at the first of them fit
    too, so checking neighbours is enough. An unsorted list is refused, because it would
    give a wrong answer silently.
  - **Level 2:** group the times by user in a `Map`, sort each user's times, run Level 1. A
    `Map` and not a plain object, so a user id like `__proto__` works. Sorted as numbers,
    because sorting as text puts 100 before 9.
  - **Level 3:** keep only each user's last `limit + 1` login times. A new login returns
    `true` only when exactly `limit` logins are in its window: it is the login that crossed
    the line. So a 4th login in the same burst is not reported again. Older times can never
    change the answer: if an older login were in the window, the `limit + 1` newer ones would
    be too.
  - **Level 4 (3 servers):** send each user to the same server, or share the counts. Sending
    each user to one server breaks when a server restarts or one is added. I chose a shared
    store such as Redis, running the Level 3 step as one script, so two servers cannot both
    read "2 logins" at the same moment. Keys expire after the window. If Redis is down, each
    server falls back to its own monitor, rather than blocking every user.

- How far I got (which level) and what stopped me:
  Levels 1–3 in code, Level 4 in words (the brief allows that). The README also covers what to
  do with a flagged user (ask for a second factor rather than lock the account, otherwise
  anyone could lock anyone out), cleaning up users who never come back, and logins arriving
  out of order.

- How I checked it works (tests, tricky inputs I tried):
  - 26 tests: empty list; 2 logins; exactly 600 s (true) and 601 s (false); 3 logins in the
    same second; unsorted lists, `NaN` and bad rules refused; times 9, 100, 600 sorted as
    numbers; `__proto__` as a user id; the 4th login returns `false`; a new burst after the
    window moves on; other rules such as 5 in 60 s.
  - Every level is compared with a slow, obviously correct version on thousands of random
    inputs, and Level 3 flags the same users as Level 2.
  - Huge inputs: 1 million and 2 million logins.
  - The tests themselves were checked by breaking the code on purpose (`limit` instead of
    `limit + 1`, 600 s made exclusive): tests failed every time.

- Cost (Big-O) and where it would break at large scale:
  - Level 1: O(n) time, O(1) memory.
  - Level 2: O(n log n) time, O(n) memory.
  - Level 3: O(limit) per login, O(limit) memory per user.
  - Breaks: Level 3 keeps users who never come back, so memory grows until a cleanup is
    added. On several servers each one sees only its own logins, which is Level 4.

### Problem 2: First free meeting slot

- How I understood it (in my own words, including any assumptions I made):
  Find free time inside 09:00–18:00, first for one person, then a slot for everyone, then
  the slot that the most people can make. A busy block runs from `start` up to, but not
  including, `end`: busy 09:00–10:00 means free again at 10:00, so meetings that touch
  leave no gap.
  Assumptions:
  - Times are whole minutes from 0 to 1440, and a block cannot end before it starts.
    Anything else is refused with an error naming the block, such as `people[2][5]`.
  - Busy time outside 09:00–18:00 is ignored, and a block crossing 09:00 or 18:00 is cut.
  - The meeting is at least 1 minute long, an empty list of people is refused, and "no slot"
    is `null`.

- Options I considered, and why I picked this one:
  - **Level 1:** sort the blocks by start and walk through them once, keeping `freeFrom`,
    the first minute not yet busy. `freeFrom = max(freeFrom, end)`: the `max` matters when a
    short meeting sits inside a long one.
  - **Level 2:** intersect each person's free time one person at a time, or notice that
    "everyone is free" means "nobody is busy": put all busy blocks in one list and run
    Level 1. Same answer with less code, so I picked the second.
  - **Level 3, speed:** 500 people × 30 blocks = 15,000 blocks. Sorting once is about
    15,000 × 14 comparisons; checking every minute against every block is about 8 million.
  - **Level 3, most people:** a person free from `f` to `g` can start the meeting at any
    minute from `f` to `g − d`. I keep one counter per start minute: +1 at `f`, −1 just after
    `g − d`, then a running total gives how many people can start at each minute. The
    earliest highest total wins, and the result lists who can and cannot come. When a slot
    fits everyone, this gives the same slot as Level 2.
  - **Level 4 (time zones), in words:** times become real moments (UTC), and each person has a
    time zone like `Asia/Kolkata`, not a fixed offset, because daylight saving changes on
    different dates in different countries. Each person's working hours are turned into UTC
    for that date, and then Levels 1–3 work unchanged. Working hours can cross midnight, and
    weekdays are local. Often nobody's hours overlap (New York and Bengaluru), so the "most
    people" answer from Level 3 becomes the useful one.

- How far I got (which level) and what stopped me:
  Levels 1–3 in code, Level 4 in words. The README also covers breaks between meetings, the
  next 5 working days and preferred times.

- How I checked it works (tests, tricky inputs I tried):
  - 27 tests: no meetings; busy all day; any order; overlapping, nested and touching
    meetings; meetings at 09:00 and 18:00; outside working hours; 0-minute meetings; the
    caller's list is not changed; a gap exactly `d` long fits and one minute shorter does
    not; everyone free long enough but not at the same time; a slot ending exactly at 18:00;
    a meeting longer than the day; a later slot with more people beats an earlier one with
    fewer; ties take the earliest.
  - Every level is compared with a slow version that checks minute by minute, on 3,000 random
    cases each.
  - 500 people with 30 blocks each runs in a few milliseconds.
  - The tests were checked by breaking the code on purpose (no `max` in Level 1, ties taking
    the later slot): tests failed every time.

- Cost (Big-O) and where it would break at large scale:
  - Levels 1 and 2: O(n log n) time, O(n) memory, where n is the number of busy blocks.
  - Level 3: O(n log k + m), where k is the most blocks one person has and m = 540 minutes.
  - Breaks: one counter per minute is fine for one working day, but seconds or a range of
    many days make m large. Then I would sort the start and end points instead, which does
    not depend on m.

## How I used AI

- Tools used: Claude Code (Claude, in VS Code) wrote most of the code, tests and documents.
  Sourcery (an AI reviewer on GitHub) reviewed the pull requests.
- 2–3 important prompts I gave and what I did with the answer:
  1. I gave Claude the PDF: "tell me what exactly I have to do and what to prepare". From its
     answer I chose Problem 4 plus Problems 1 and 2, and worked one level at a time, one pull
     request per level, which I merged myself.
  2. "Look at the Sourcery comments on PR N, and resolve the ones that are actually issues."
     Some were real bugs. For example, the overdue list's "waiting for" lookup checked the
     agency on the link between two tasks but not on the task itself; now it checks both,
     and a test plants links between two agencies to prove neither sees the other's task.
  3. "I think this assignment is not as complicated as you are making it… stick to the PDF."
     This led to the change below.
- One thing the AI got wrong or that I changed, and how I noticed:
  It built far more than the brief asked: working Redis code for Problem 1 Level 4,
  time-zone code for Problem 2 Level 4, code for breaks between meetings, extra benchmarks,
  and four long design documents (570 lines). I noticed when I compared it with the PDF: it
  expects 6–10 hours, allows Level 4 in words, and says I must explain every line live. I had
  it cut back to what the brief asks (pull requests #7 and #9). Claude also drafted this file
  from the work in the repository; I read it and checked that I can explain each point.

## If I had one more week

- What I would improve first, and why:
  Rate-limit login attempts with Problem 1's detector, at `POST /api/auth/login`. Login has
  no limit today, which is the tracker's biggest gap, and it joins the two problems: the
  Level 3 monitor works there directly, and Level 4 already says how to share it across
  servers.

## Time spent

- Roughly how many hours, per problem:
  Problem 4: 8 hours. Problem 1: 2 hours. Problem 2: 2 hours. About 12 hours in all.
