# Overdue dashboard

Problem 4, Level 4. The page is **Overdue** in the app's header. Its API is `GET /api/overdue`.

## Why I chose it

Level 4 offered five ideas. I picked the overdue dashboard for three reasons:

- **It is the only one built for the agency itself.** Docker, deployment and measurements
  help reviewers and developers. An agency's first question each morning is "which clients
  are we letting down, and what is stuck?". Before this, the app could only answer that by
  opening clients one at a time.
- **It uses everything the earlier levels built, in a new kind of query:**
  - due dates and statuses (Level 1);
  - the 50,000-client scale (Level 2);
  - agency isolation in a query that adds up a whole agency's data (Level 3);
  - task dependencies (Level 3): each late task shows the unfinished tasks it is waiting for.
- **It is where a performance measurement tells you something.** It is the first query whose
  cost grows with the agency's data rather than with the page size, so I measured it (below).

Why not the others:

- **Docker for the whole app:** Postgres already runs in Docker, and the README is four
  commands. Packaging the API and the web app as well would save a reviewer one
  `npm install`, and shows little judgement.
- **Deployment with a live link:** it needs a hosting account and secrets. A public demo where
  anyone can sign up would also need login rate limiting first (see Problem 1).
- **Activity history:** useful, but every write must remember to record it, and nothing in the
  app asks "who changed this?" yet.

## What counts as overdue

| Rule | Why |
|---|---|
| A task is overdue when it is **not done** and its **due date is before today** | A task due today is not late yet: the day is not over |
| Tasks **in progress** count | Started is not delivered |
| **"Today" is the browser's date**, sent as `?today=` | A due date is a calendar day with no time zone, so whether it has passed depends on where the person is. At 2 am in India it is still yesterday in UTC. The client page already decides "Overdue" with the browser's date, and the two pages must agree. Without `today`, the API uses today in UTC |
| **Archived clients** are left out | They are hidden everywhere else too |
| **Paused clients** are included, with their badge | Pausing the work does not cancel what was promised; hiding them would hide a real problem |

`today` is not trusted with anything. It only decides which of your own agency's tasks count
as late; any date, however wrong, still only shows your agency's data.

## The order

**Worst first:**

1. The client whose oldest overdue task is oldest: the one kept waiting longest.
2. Then the one with the most overdue tasks.
3. Then A to Z, ignoring case, then by id.

I considered "most overdue tasks first" as the main order. But five tasks a day late can be
one small batch, while one task 40 days late means a client ignored for a month. Every card
shows both numbers, so the reader can judge.

The order is total: two clients can never tie completely, because the id breaks the last tie.
That is what lets pages continue without skipping or repeating a client, as in the client
list. The cursor holds the last client's date, count, name and id.

## What each client shows

- **Its 5 most overdue tasks**, then "and N more overdue tasks", which links to the client's
  page. A client with 200 late tasks should not push every other client off the screen.
- **How late each task is**, in days.
- **What each task is waiting for**: the unfinished tasks it needs (Level 3 dependencies),
  marked "(also overdue)" when they are late too. These are listed even when they are not
  overdue themselves, because they are what blocks it. This tells the reader where to push:
  chase "Write brief", not "Design".
  - At most 3 per task, soonest due first, then "and N more". A task that needs hundreds of
    others would otherwise make the page, and the response, as big as the agency's data.
    Level 3's error messages name at most 3 tasks for the same reason.
- **The client's name opens its page**, and that page's back link returns to the overdue list.

## API

`GET /api/overdue?today=2026-12-17&limit=20&cursor=…`

```json
{
  "today": "2026-12-17",
  "totals": { "clients": 13379, "tasks": 15006 },
  "items": [
    {
      "id": 27965, "name": "Coral Ventures & Co", "status": "active",
      "overdueCount": 3, "oldestDueDate": "2026-11-07",
      "tasks": [
        { "id": 12448, "title": "Budget review", "dueDate": "2026-11-07", "status": "in_progress",
          "daysOverdue": 40, "waitingForCount": 0, "waitingFor": [] }
      ]
    }
  ],
  "nextCursor": "WyIyMDI2LTExLTA3Iiw…"
}
```

`totals` covers the whole agency, not only the page. Each client lists at most 5 tasks
(`overdueCount` has them all) and each task at most 3 it is waiting for (`waitingForCount`
has them all), so a page has a fixed maximum size. `limit` and `cursor` work as in the client
list. A `today` that is not a real `YYYY-MM-DD` date gets a 400.

Where the code lives:

| What | File |
|---|---|
| The rules: what overdue means, the order, the caps (5 tasks, 3 waited for), one snapshot | `tracker/server/src/services/overdue.ts` |
| The SQL, every query filtered by agency | `tracker/server/src/repos/overdue.ts` |
| Input checks (`today`, `limit`, `cursor`) | `tracker/server/src/schemas/overdue.ts` |
| The page | `tracker/web/src/pages/OverduePage.tsx` |

## Cases that are easy to miss

- **Midnight between two pages.** "Load more" sends the date the first page used, not the
  current one. Otherwise page 2 would be measured against a different day from page 1, and
  the cursor would point into a different list. The browser check moves the clock from
  23:59:30 to 00:00:30 before clicking "Load more". It fails if the page sends the new date.
- **Totals that disagree with the list.** The totals, the clients and their tasks are three
  queries. They run in one read-only `REPEATABLE READ` transaction, so all three see the
  same moment. A task finished between two of the queries cannot leave a client saying
  "3 overdue tasks" while listing 2.
- **Counting days:** due yesterday is 1 day late, due today is not late, and the count is
  right across a leap day and a year end. Postgres does the subtraction on dates, so time
  zones and daylight saving cannot shift it by a day.
- **A client with more late tasks than are shown,** or a task waiting for more than 3. The
  counts are of all of them; the lists show the oldest 5 and the soonest 3.
- **The other agency.** Agency B's list contains none of A's clients or tasks, and none of
  the titles A's tasks are waiting for.
  - The "waiting for" lookup filters both the link and the task it leads to by agency. The
    database already refuses a link between two agencies, so this is a second layer.
  - A test drops the database's foreign keys inside a transaction that is rolled back,
    plants such links, and checks the query still shows nothing of the other agency.
- **The server's time zone.** Without `?today=`, the date is today in UTC, not the server's
  local date. The test fixes the clock at 23:30 and 00:30 UTC. The tests run in India's time
  zone, where at 23:30 UTC it is already the next day.
- **Empty list, invalid date, invalid cursor:** an empty state, then a 400 for each of the
  other two.

## Speed

Measured like the client list: `npm run seed`, then `npm run benchmark`. The benchmark times
the SQL the API runs, using Postgres's `EXPLAIN ANALYZE`, and takes the median of 9 runs on
an Apple M3 with PostgreSQL 16 in Docker. "Worst case" sets today a year ahead, so every
unfinished task counts as overdue.

The dashboard adds **no index**. The table also shows the two indexes that looked useful,
each one tried inside a transaction that is rolled back.

### 50,000 clients per agency (the required scale)

The Demo Agency has 67,459 tasks; 15,006 of them are overdue, across 13,379 clients.

| Query | As built (ms) | Index on `(agency_id, due_date)`, unfinished tasks (ms) | Index on `(agency_id, client_id, due_date)`, unfinished tasks (ms) |
|---|---:|---:|---:|
| Totals | 11.4 | 9.7 | 8.8 |
| First page of clients | 18.0 | 17.1 | 15.3 |
| Page after client 5,000 | 16.4 | 14.1 | 14.0 |
| Tasks of the page's 20 clients | 0.3 | 0.2 | 0.3 |
| Worst case: totals | 21.8 | 18.2 | 14.2 |
| Worst case: first page | 33.4 | 32.7 | 29.4 |

**End to end** (browser → Vite proxy → API → database, median of 10 requests): **about 30 ms**
(29 and 31 ms in two runs) for the first page with its totals.

### 10× more: 500,000 clients per agency

675,177 tasks; 150,178 of them overdue, across 134,108 clients.

| Query | As built (ms) | Index on `(agency_id, due_date)` (ms) | Index on `(agency_id, client_id, due_date)` (ms) |
|---|---:|---:|---:|
| Totals | 94 | 111 | 80 |
| First page of clients | 147 | 135 | 136 |
| Page after client 5,000 | 140 | 138 | 135 |
| Tasks of the page's 20 clients | 0.3 | 0.2 | 0.3 |
| Worst case: totals | 328 | 269 | 146 |
| Worst case: first page | 486 | 485 | 309 |

### Why no index

- **The work is reading every overdue task, and no index avoids that.** Ranking clients needs
  each client's oldest overdue date and count, so every overdue task must be read, whatever
  the page size. About a quarter of the agency's tasks are overdue. An index pays off when a
  query needs a few rows out of many; here a plain scan of the table is nearly as fast.
- **The gain is a few milliseconds at the required scale** (about 30 ms becomes about 25 ms).
  Every task insert and status change would pay to keep the index up to date.
- **At 500,000 clients the better index helps only the worst case:** 814 ms becomes 455 ms.
  The normal case barely moves. An index does not fix growth that is proportional to the data.

### Where it would break, and what I would change

At 500,000 clients a dashboard load costs about 240 ms, and 800 ms in the worst case. Past
that I would change the design rather than add indexes:

- Store on each client the due date of its oldest unfinished task, and index it. Each client
  needs only that one date: it is overdue when that date is before today. So when the day
  changes, nothing needs updating.
- The page would then read that index in order and stop after 21 clients, like the client
  list. The cost would be the same on every page, however much data there is.
- The cost is keeping that date right: every task change would update it in the same
  transaction. Changes to a task's status, due date or dependencies already lock the client
  row since Level 3; creating a task would need the same lock.
- What would be lost:
  - The "most overdue tasks" tie-break goes, because that count depends on today and
    cannot be stored.
  - The exact task total would need its own counting, or a cache.

I would make that change when agencies really have six-figure overdue counts, not before.

## Known limits

- **A client can move between pages while you page.** A task finished meanwhile changes its
  client's position, as a rename does in the client list. The page drops a client it
  already shows, so it is never listed twice.
- **The dashboard is read-only.** You change a task on its client's page; coming back
  reloads the list.
- **People in different time zones see different lists around midnight.** That is
  deliberate: "late" means late for the person looking.

## How I checked it

- **API tests** (`tracker/server/tests/overdue.test.ts`, plus the isolation and login tests):
  - what counts as overdue, and the day count;
  - the order with ties at every level;
  - paging with ties at the page boundaries;
  - the 5-task cap, "waiting for" and its 3-task cap;
  - the UTC fallback, at two fixed moments;
  - bad dates and tampered cursors;
  - the other agency, including through links planted with the foreign keys dropped.
- **Breaking the code on purpose** to see each test fail:
  - Removing the agency filter fails 2 isolation tests.
  - Counting "due today" as overdue fails 2 tests.
  - Including archived clients fails 1 test.
  - Not negating the count in the cursor fails the paging test.
  - Not filtering the needed task by agency (in this lookup or in either Level 3 query)
    fails the planted-link test.
  - Removing the 3-task cap fails its test.
  - Using the local date for the fallback fails the UTC test.
- **A browser script** with 41 checks:
  - what each card shows;
  - finishing a task on the client page, then coming back;
  - the loading, error and empty states;
  - paging through the seeded agency's 13,379 clients;
  - the midnight case.
- **Web unit tests** for the labels, and for merging pages while keeping the totals.
