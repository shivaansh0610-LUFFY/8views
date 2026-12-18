# 8views take-home

| Problem | Folder | Status |
|---|---|---|
| 4. Client and task tracker (required) | [`tracker/`](tracker/) | Levels 1–4 done |
| 1. Suspicious logins | [`problems/p1-suspicious-logins/`](problems/p1-suspicious-logins/) | Levels 1–3 in code, Level 4 explained |
| 2. First free meeting slot | [`problems/p2-meeting-slots/`](problems/p2-meeting-slots/) | Levels 1–3 in code, Level 4 explained |

How I approached each problem is in [APPROACH.md](APPROACH.md).

**Problem 4, Level 4** is an overdue dashboard: which clients have late work, worst first, and
what each late task is waiting for. Why I chose it is [below](#level-4-overdue-dashboard).

## Run the tracker

You need **Node 22.12+** and **Docker**.

```bash
npm install        # installs the API and the web app (npm workspaces)
npm run db:up      # starts Postgres 16 (port 5433) in Docker, waits until ready
npm run migrate    # creates the tables
npm run dev        # API on http://localhost:4000, web app on http://localhost:5173
```

Open http://localhost:5173 and choose **Create an agency**. To see that two agencies cannot
see each other's data, log out and create a second one (or use the sample logins below).

No `.env` file is needed: the defaults match `docker-compose.yml`. To change them, copy
`tracker/server/.env.example` to `tracker/server/.env`.

Stop it with `npm run db:down`. Your data is kept in a Docker volume.

### Sample data and speed measurements

```bash
npm run seed        # REPLACES all data: 2 agencies x 50,000 clients, plus tasks and dependencies (a few seconds)
npm run benchmark   # times the client list with and without its indexes
```

The seed creates one login per agency:

| Agency | Email | Password |
|---|---|---|
| Demo Agency (50,000 clients, with tasks) | `demo@demo-agency.test` | `demo-password` |
| Other Agency (50,000 clients) | `other@other-agency.test` | `other-password` |

## How the tracker works

**Where the rules live.** Routes only read the request and send the response. Business
rules are in `src/services/`, input checks in `src/schemas/` (zod), and all SQL in
`src/repos/`, where every query is filtered by the caller's agency.

### Level 2: fast with 50,000 clients

**Cursor pagination, not `OFFSET`.** `OFFSET 25000` reads and throws away 25,000 rows, so
later pages get slower. A cursor ("the 20 clients after this one") costs the same on every
page, and a client added meanwhile cannot shift the next page. The price: no page numbers,
so the UI has a "Load more" button.

**Two indexes** ([migrations/002_client_list_indexes.sql](tracker/server/migrations/002_client_list_indexes.sql)):

1. `(agency_id, lower(name), id) WHERE archived_at IS NULL`: exactly the list's filter and
   order, so Postgres reads 21 entries and stops instead of sorting every client. `id`
   breaks ties between equal names, so a page boundary never skips or repeats a client.
2. A trigram (GIN) index on `name`, for search (`name ILIKE '%ocean%'`). A normal index
   cannot help when the pattern starts with `%`.

Measured with `EXPLAIN ANALYZE` on 50,000 clients per agency (median of 9 runs):

| Query | Without indexes | With indexes |
|---|---:|---:|
| First page | 11.3 ms | 0.02 ms |
| Page after row 25,000 (cursor) | 15.6 ms | 0.02 ms |
| Page after row 25,000 (`OFFSET`, for comparison) | 44.2 ms | 9.4 ms |
| Search "zephyr" (rare) | 22.9 ms | 0.02 ms |
| Search "media" (common) | 24.0 ms | 0.24 ms |

### Level 3: agencies kept apart

- **The agency comes only from the login session.** No URL or body field names an agency,
  and unknown fields are rejected.
- **Every SQL query filters by that agency.** Another agency's client or task is simply
  not found.
- **Another agency's id answers 404, exactly like an id that does not exist.** A 403 would
  confirm that the id exists.
- **The database refuses cross-agency links** too: a task references its client by
  `(client_id, agency_id)`, so a bug would show up as an error, not a leak.
- **Every `/api` route needs login by default** (one line in `app.ts`), so a route added
  later cannot be forgotten.

Checked by [tests/isolation.test.ts](tracker/server/tests/isolation.test.ts): agency B sends
every request with agency A's real ids and must get the same answer as for an id that does
not exist.

**Login:** passwords hashed with scrypt; a random session token in an `HttpOnly` cookie, with
only its hash stored. Sessions live in the database rather than in a JWT, so logging out
really ends them.

### Level 3: task dependencies

**The rule:** a task that is in progress or done has all the tasks it needs done. So a task
cannot start, or be marked done, while a task it needs is not done; and a done task cannot
be reopened while a task that needs it has started.

- **Loops:** before adding "A needs B", search from B along the existing links (depth-first,
  [src/lib/dependencyGraph.ts](tracker/server/src/lib/dependencyGraph.ts)). If it reaches A,
  refuse, and name the loop in the message. O(tasks + links) for one client.
- **Two requests at the same moment:** "A needs B" and "B needs A" could each find no loop.
  So each change locks the client's row first (`SELECT … FOR UPDATE`), and the second request
  waits and checks against the first one's result. A test sends both at once.
- **Assumption:** a task can only need tasks of the same client, so every dependency is
  visible on one page.

### Level 4: overdue dashboard

**Why this one:** it is the only option built for the agency itself, answering "which
clients are we letting down, and what is stuck?", and it uses all the earlier levels. Postgres
already runs in Docker, and deployment would need hosting and secrets.

- **Overdue** means not done and due before today. "Today" is the browser's date, because a
  due date has no time zone. Archived clients are left out; paused ones are included.
- **Order:** the client whose oldest overdue task is oldest comes first, then the most
  overdue tasks, then the name.
- Each client shows its 5 most overdue tasks, and what each one is waiting for.
- **Speed:** about 30 ms end to end at 50,000 clients. I added no index: the query must read
  every overdue task anyway, and the best index I tried saved only a few milliseconds.

### Known limits

- Login attempts are not rate limited. Problem 1's detector would plug in at
  `POST /api/auth/login`.
- No email verification, password reset or roles.
- A 1–2 letter search cannot use the trigram index (about 24 ms at 50,000 clients).
- A client renamed while someone is paging can be missed or shown again.

## Problem 1: Suspicious logins

```bash
npm test -w problems/p1-suspicious-logins        # needs nothing running
```

The approach for each level, its cost and the test cases are in
[problems/p1-suspicious-logins/README.md](problems/p1-suspicious-logins/README.md).

## Problem 2: First free meeting slot

```bash
npm test -w problems/p2-meeting-slots            # needs nothing running
```

The approach for each level, its cost and the test cases are in
[problems/p2-meeting-slots/README.md](problems/p2-meeting-slots/README.md).

## Tests

```bash
npm run db:up      # the tracker's tests need Postgres running
npm test           # the tracker's API and web tests, and Problems 1 and 2
```

Tests use a separate `tracker_test` database, so they never touch your development data.
The API tests cover validation, pagination edge cases (ties at page boundaries, accented
names, tampered cursors), archiving, login and sessions, one agency trying every
request with another agency's ids, task dependencies (loops, blocked starts, and two
conflicting changes sent at the same moment), and the overdue list (what counts as late, the
order and its ties across pages, the date the browser sends). The web tests cover date display
across time zones, merging pages, and which tasks a task is waiting for. Problems 1 and 2
check each level against a slow, obviously correct version on thousands of seeded random
inputs.

## API

Every error has the same shape: `{ "error": { "code", "message", "details"? } }`.

Login sets an `HttpOnly` session cookie. Every route except `/api/health` and `/api/auth/*`
needs it and answers 401 without it. Everything below acts for the logged-in user's agency
only: another agency's ids answer 404, the same as ids that do not exist.

| Method | Path | What it does |
|---|---|---|
| POST | `/api/auth/register` | Create a new agency and its first user `{ agencyName, email, password }` (8–200 characters), and log in. 409 if the email already has an account |
| POST | `/api/auth/login` | `{ email, password }`; email ignores capital letters. 401 "Email or password is incorrect" |
| POST | `/api/auth/logout` | End the session (also on the server) |
| GET | `/api/auth/me` | The logged-in `{ user, agency }`, or 401 |
| GET | `/api/clients?search=&limit=&cursor=` | Non-archived clients, A to Z, one page at a time: `{ items, nextCursor }`. `search` matches part of the name, any case. `limit` is 1–100 (default 20). Pass `nextCursor` back as `cursor` for the next page; it is `null` on the last page |
| POST | `/api/clients` | Create `{ name, status? }`; status is `active` (default) or `paused` |
| GET | `/api/clients/:id` | One client |
| PATCH | `/api/clients/:id` | Change `{ name?, status? }` |
| POST | `/api/clients/:id/archive` | Hide the client (kept in the database) |
| GET | `/api/clients/:id/tasks` | The client's tasks, soonest due first. Each has `dependsOn`: the ids of the tasks it needs |
| POST | `/api/clients/:id/tasks` | Create `{ title, dueDate: "YYYY-MM-DD", status? }` |
| PATCH | `/api/tasks/:id` | Change `{ title?, dueDate?, status? }`; status is `todo`, `in_progress` or `done`. 409 if the dependency rule forbids it (see below) |
| PUT | `/api/tasks/:id/dependencies/:neededId` | Task `:id` now needs task `:neededId` (same client). 409 if it would make a loop. Repeating it changes nothing. Returns the task |
| DELETE | `/api/tasks/:id/dependencies/:neededId` | Task `:id` no longer needs it. Returns the task |
| GET | `/api/overdue?today=&limit=&cursor=` | Clients with overdue tasks (not done, due before `today`), worst first: `{ today, totals, items, nextCursor }`. Each client has its 5 most overdue tasks, and each task the first 3 unfinished tasks it is waiting for, with counts of all. `today` is `YYYY-MM-DD`, the browser's date (default: today in UTC). Paged like the client list |

Archived clients, their tasks, and ids that cannot exist (`abc`, `-1`) all answer 404.

**Dependency rule:** a task that is in progress or done has all the tasks it needs done. So a
task cannot start or be finished while a task it needs is not done. A done task cannot be
reopened while a task that needs it has started. More [above](#level-3-task-dependencies).

## Layout

```
docker-compose.yml        Postgres for development and tests
tracker/server/           Express + TypeScript API
  migrations/             SQL schema changes, applied in file-name order
  src/app.ts              builds the Express app (tests use it directly); which routes need login
  src/middleware/requireAuth.ts   reads the session cookie: who is logged in, which agency
  src/routes/             HTTP only: read the request, call a service, send the response
  src/schemas/            input rules (zod): required fields, lengths, real dates
  src/services/           business rules (dependencies: services/tasks.ts; overdue: services/overdue.ts)
  src/lib/dependencyGraph.ts   finding loops between tasks
  src/repos/              SQL; every query is scoped to the caller's agency
  tests/                  API tests (Vitest + Supertest)
tracker/web/              React + Vite frontend
  src/pages/              login, the client list, a client's page, the overdue list
  src/components/         forms, task rows, loading / empty / error states
  src/hooks/useAsync.ts   loading data, cancelling stale requests
  src/hooks/useSession.ts who is logged in; follows logins and logouts in other tabs
problems/p1-suspicious-logins/    Problem 1, one file per level
  src/hasBurst.ts                 Level 1: one user's sorted logins
  src/findSuspiciousUsers.ts      Level 2: many users, any order
  src/LoginMonitor.ts             Level 3: live, one login at a time (Level 4 is in its README)
problems/p2-meeting-slots/        Problem 2, one file per level
  src/interval.ts                 time blocks, the working day, input checks
  src/freeBlocks.ts               Level 1: one person's free blocks
  src/earliestCommonSlot.ts       Level 2: the earliest slot when everyone is free
  src/bestSlot.ts                 Level 3: the slot where the most people are free (Level 4 is in its README)
```
