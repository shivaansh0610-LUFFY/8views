# 8views take-home

| Problem | Folder | Status |
|---|---|---|
| 4. Client and task tracker (required) | [`tracker/`](tracker/) | Levels 1–4 done |
| 1. Suspicious logins | [`problems/p1-suspicious-logins/`](problems/p1-suspicious-logins/) | Levels 1–4 done |
| 2. First free meeting slot | [`problems/p2-meeting-slots/`](problems/p2-meeting-slots/) | Levels 1–4 done |

How I approached each problem is in [APPROACH.md](APPROACH.md).

**Problem 4, Level 4** is an overdue dashboard: which clients have late work, worst first, and
what each late task is waiting for. I chose it because it is the one option built for the
agency rather than for the reviewer, and it builds on all three earlier levels. The reasons,
the rules and the speed measurements are in [docs/overdue-dashboard.md](docs/overdue-dashboard.md).

## Run the tracker

You need **Node 22.12+** and **Docker**.

```bash
npm install        # installs the API and the web app (npm workspaces)
npm run db:up      # starts Postgres 16 (port 5433) and Redis 7 (port 6380) in Docker, waits until ready
npm run migrate    # creates the tables
npm run dev        # API on http://localhost:4000, web app on http://localhost:5173
```

Open http://localhost:5173 and choose **Create an agency**. To see that two agencies cannot
see each other's data, log out and create a second one (or use the sample logins below).

No `.env` file is needed: the defaults match `docker-compose.yml`. To change them, copy
`tracker/server/.env.example` to `tracker/server/.env`.

Stop them with `npm run db:down`. Your data is kept in a Docker volume. Only Problem 1 uses Redis.

### Sample data and speed measurements

```bash
npm run seed        # REPLACES all data: 2 agencies x 50,000 clients, plus tasks and dependencies (a few seconds)
npm run benchmark   # times the client list and the overdue list, with and without indexes
```

The seed creates one login per agency:

| Agency | Email | Password |
|---|---|---|
| Demo Agency (50,000 clients, with tasks) | `demo@demo-agency.test` | `demo-password` |
| Other Agency (50,000 clients) | `other@other-agency.test` | `other-password` |

More detail:

- [docs/performance.md](docs/performance.md): measurements, and the reasoning behind the indexes.
- [docs/agency-isolation.md](docs/agency-isolation.md): how login works, and how agencies are kept apart.
- [docs/task-dependencies.md](docs/task-dependencies.md): the dependency rules, finding loops, and
  two changes at the same moment.
- [docs/overdue-dashboard.md](docs/overdue-dashboard.md): the overdue dashboard (Level 4): why I
  chose it, what counts as overdue, and its measurements.

## Problem 1: Suspicious logins

```bash
npm test -w problems/p1-suspicious-logins        # Level 4 needs Redis: npm run db:up
npm run benchmark -w problems/p1-suspicious-logins
```

The approach for each level, its cost, the test cases and the measurements are in
[problems/p1-suspicious-logins/README.md](problems/p1-suspicious-logins/README.md).

## Problem 2: First free meeting slot

```bash
npm test -w problems/p2-meeting-slots            # needs nothing running
npm run benchmark -w problems/p2-meeting-slots
```

The approach for each level, its cost, the test cases and the measurements are in
[problems/p2-meeting-slots/README.md](problems/p2-meeting-slots/README.md).

## Tests

```bash
npm run db:up      # tests need Postgres and Redis running
npm test           # the tracker's API and web tests, and Problems 1 and 2
```

Tests use a separate `tracker_test` database, so they never touch your development data.
The API tests cover validation, pagination edge cases (ties at page boundaries, accented
names, tampered cursors), archiving, login and sessions, one agency trying every
request with another agency's ids, task dependencies (loops, blocked starts, and two
conflicting changes sent at the same moment), and the overdue list (what counts as late, the
order and its ties across pages, the date the browser sends). The web tests cover date display
across time zones, merging pages, and which tasks a task is waiting for. Problem 1's tests
compare each level with a slow, obviously correct version on thousands of seeded random
inputs, and Level 4 runs against a real Redis. Problem 2's tests do the same, with a check
that looks at every minute of the day one by one.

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
reopened while a task that needs it has started. Details: [docs/task-dependencies.md](docs/task-dependencies.md).

## Layout

```
docker-compose.yml        Postgres for development and tests; Redis for Problem 1, Level 4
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
  src/LoginMonitor.ts             Level 3: live, one login at a time
  src/SharedLoginMonitor.ts       Level 4: several servers sharing one Redis
  scripts/benchmark.ts            the measurements in its README
problems/p2-meeting-slots/        Problem 2, one file per level
  src/interval.ts                 time blocks, the working day, input checks
  src/freeBlocks.ts               Level 1: one person's free blocks
  src/earliestCommonSlot.ts       Level 2: the earliest slot when everyone is free (made fast in Level 3)
  src/bestSlot.ts                 Level 3: the slot where the most people are free
  src/bestSlotAcrossTimeZones.ts  Level 4: time zones, each person's own working hours
  src/timeZones.ts                local clock times as real moments (daylight saving time)
  src/withBreaks.ts               going further: breaks between meetings
  scripts/benchmark.ts            the measurements in its README
```
