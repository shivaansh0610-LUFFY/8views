# 8views take-home

| Problem | Folder | Status |
|---|---|---|
| 4. Client and task tracker (required) | [`tracker/`](tracker/) | Levels 1–2 done |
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

Open http://localhost:5173.

No `.env` file is needed: the defaults match `docker-compose.yml`. To change them, copy
`tracker/server/.env.example` to `tracker/server/.env`.

Stop the database with `npm run db:down`. Your data is kept in a Docker volume.

### Sample data and speed measurements

```bash
npm run seed        # REPLACES all data: 2 agencies x 50,000 clients, plus tasks (a few seconds)
npm run benchmark   # times the client-list query with and without its indexes
```

The app shows the first agency ("Demo Agency"). Results and the reasoning behind the
indexes: [docs/performance.md](docs/performance.md).

## Tests

```bash
npm run db:up      # tests need the database running
npm test
```

Tests use a separate `tracker_test` database, so they never touch your development data.
The API tests cover validation, pagination edge cases (ties at page boundaries, accented
names, tampered cursors) and archiving; the web tests cover date display across time zones
and merging pages.

## API

Every error has the same shape: `{ "error": { "code", "message", "details"? } }`.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/clients?search=&limit=&cursor=` | Non-archived clients, A to Z, one page at a time: `{ items, nextCursor }`. `search` matches part of the name, any case. `limit` is 1–100 (default 20). Pass `nextCursor` back as `cursor` for the next page; it is `null` on the last page |
| POST | `/api/clients` | Create `{ name, status? }`; status is `active` (default) or `paused` |
| GET | `/api/clients/:id` | One client |
| PATCH | `/api/clients/:id` | Change `{ name?, status? }` |
| POST | `/api/clients/:id/archive` | Hide the client (kept in the database) |
| GET | `/api/clients/:id/tasks` | The client's tasks, soonest due first |
| POST | `/api/clients/:id/tasks` | Create `{ title, dueDate: "YYYY-MM-DD", status? }` |
| PATCH | `/api/tasks/:id` | Change `{ title?, dueDate?, status? }`; status is `todo`, `in_progress` or `done` |

Archived clients, their tasks, and ids that cannot exist (`abc`, `-1`) all answer 404.

## Layout

```
docker-compose.yml        Postgres for development and tests
tracker/server/           Express + TypeScript API
  migrations/             SQL schema changes, applied in file-name order
  src/app.ts              builds the Express app (tests use it directly)
  src/routes/             HTTP only: read the request, call a service, send the response
  src/schemas/            input rules (zod): required fields, lengths, real dates
  src/services/           business rules
  src/repos/              SQL; every query is scoped to the caller's agency
  tests/                  API tests (Vitest + Supertest)
tracker/web/              React + Vite frontend
  src/pages/              the client list and the client page
  src/components/         forms, task rows, loading / empty / error states
  src/hooks/useAsync.ts   loading data, cancelling stale requests
```
