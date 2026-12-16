# 8views take-home

| Problem | Folder | Status |
|---|---|---|
| 4. Client and task tracker (required) | [`tracker/`](tracker/) | Levels 1–3 done |
| 1. Suspicious logins | `problems/p1-suspicious-logins/` | Not started |
| 2. First free meeting slot | `problems/p2-meeting-slots/` | Not started |

How I approached each problem is in [APPROACH.md](APPROACH.md).

## Run the tracker

You need **Node 22.12+** and **Docker**.

```bash
npm install        # installs the API and the web app (npm workspaces)
npm run db:up      # starts Postgres 16 in Docker on port 5433, waits until it is ready
npm run migrate    # creates the tables
npm run dev        # API on http://localhost:4000, web app on http://localhost:5173
```

Open http://localhost:5173 and choose **Create an agency**. To see that two agencies cannot
see each other's data, log out and create a second one (or use the sample logins below).

No `.env` file is needed: the defaults match `docker-compose.yml`. To change them, copy
`tracker/server/.env.example` to `tracker/server/.env`.

Stop the database with `npm run db:down`. Your data is kept in a Docker volume.

### Sample data and speed measurements

```bash
npm run seed        # REPLACES all data: 2 agencies x 50,000 clients, plus tasks (a few seconds)
npm run benchmark   # times the client-list query with and without its indexes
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

## Tests

```bash
npm run db:up      # tests need the database running
npm test
```

Tests use a separate `tracker_test` database, so they never touch your development data.
The API tests cover validation, pagination edge cases (ties at page boundaries, accented
names, tampered cursors), archiving, login and sessions, one agency trying every
request with another agency's ids, and task dependencies (loops, blocked starts, and two
conflicting changes sent at the same moment); the web tests cover date display across time zones
merging pages, and which tasks a task is waiting for.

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

Archived clients, their tasks, and ids that cannot exist (`abc`, `-1`) all answer 404.

**Dependency rule:** a task that is in progress or done has all the tasks it needs done. So a
task cannot start or be finished while a task it needs is not done. A done task cannot be
reopened while a task that needs it has started. Details: [docs/task-dependencies.md](docs/task-dependencies.md).

## Layout

```
docker-compose.yml        Postgres for development and tests
tracker/server/           Express + TypeScript API
  migrations/             SQL schema changes, applied in file-name order
  src/app.ts              builds the Express app (tests use it directly); which routes need login
  src/middleware/requireAuth.ts   reads the session cookie: who is logged in, which agency
  src/routes/             HTTP only: read the request, call a service, send the response
  src/schemas/            input rules (zod): required fields, lengths, real dates
  src/services/           business rules (the dependency rules: services/tasks.ts)
  src/lib/dependencyGraph.ts   finding loops between tasks
  src/repos/              SQL; every query is scoped to the caller's agency
  tests/                  API tests (Vitest + Supertest)
tracker/web/              React + Vite frontend
  src/pages/              login, the client list and the client page
  src/components/         forms, task rows, loading / empty / error states
  src/hooks/useAsync.ts   loading data, cancelling stale requests
  src/hooks/useSession.ts who is logged in; follows logins and logouts in other tabs
```
