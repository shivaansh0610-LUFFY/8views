# 8views take-home

| Problem | Folder | Status |
|---|---|---|
| 4. Client and task tracker (required) | [`tracker/`](tracker/) | In progress: skeleton |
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

## Tests

```bash
npm run db:up      # tests need the database running
npm test
```

Tests use a separate `tracker_test` database, so they never touch your development data.

## Layout

```
docker-compose.yml        Postgres for development and tests
tracker/server/           Express + TypeScript API
  migrations/             SQL schema changes, applied in file-name order
  src/app.ts              builds the Express app (tests use it directly)
  src/routes/             HTTP only: read the request, call a service, send the response
  src/services/           business rules
  src/repos/              SQL; every query is scoped to the caller's agency
  tests/                  API tests (Vitest + Supertest)
tracker/web/              React + Vite frontend
```
