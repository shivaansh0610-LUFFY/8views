# Client list performance

Problem 4, Level 2: the client list must stay fast with 50,000 clients.

## What I measured

The SQL the API actually runs (`buildListClientsQuery` in `tracker/server/src/repos/clients.ts`),
timed by Postgres with `EXPLAIN ANALYZE`, median of 9 runs, with and without the indexes.

- **Data:** 2 agencies with 50,000 clients each (100,003 rows). About 10% are archived and 20%
  paused. Names come from word lists, so many clients share a name, as in real data.
- **Machine:** Apple M3, PostgreSQL 16.16 in Docker.
- **Reproduce:** `npm run seed`, then `npm run benchmark`. The benchmark drops the indexes
  inside a transaction and rolls back, so nothing is lost. It also measures the overdue list
  (Level 4), whose results are in [overdue-dashboard.md](overdue-dashboard.md#speed).

### 50,000 clients per agency (45,048 listed for the agency measured)

| Query | Without indexes (ms) | With indexes (ms) | Plan with indexes |
|---|---:|---:|---|
| First page | 11.28 | 0.02 | Index Scan (clients_list_idx) |
| Page after row 25,000, cursor | 15.61 | 0.02 | Index Scan (clients_list_idx) |
| Page after row 25,000, OFFSET (not used; for comparison) | 44.19 | 9.37 | Index Scan (clients_list_idx) |
| Search "media" (common, spread across A to Z) | 24.04 | 0.24 | Index Scan (clients_list_idx) |
| Search "ocean" (common, all in the middle of A to Z) | 24.20 | 9.09 | Index Scan (clients_list_idx) |
| Search "zephyr" (rare) | 22.87 | 0.02 | Bitmap Index Scan (clients_name_trgm_idx) → Sort |
| Search "qqq" (no match) | 25.59 | 0.02 | Bitmap Index Scan (clients_name_trgm_idx) → Sort |
| Search "qz" (2 letters, no match) | 23.80 | 24.10 | Seq Scan → Sort |

**End to end** (browser → Vite proxy → API → database, median of 10 requests): first page
4.2 ms, next page 3.9 ms, search "ocean" 14.5 ms.

### 10× more: 500,000 clients per agency (449,906 listed)

| Query | Without indexes (ms) | With indexes (ms) |
|---|---:|---:|
| First page | 63.16 | 0.02 |
| Page after row 25,000, cursor | 80.57 | 0.02 |
| Page after row 25,000, OFFSET | 140.24 | 8.09 |
| Search "media" | 88.26 | 2.08 |
| Search "ocean" | 88.37 | **104.90** |
| Search "zephyr" | 85.01 | 0.02 |
| Search "qqq" | 82.59 | 0.01 |
| Search "qz" | 79.85 | 79.80 |

## The indexes, and why

Both are in `tracker/server/migrations/002_client_list_indexes.sql`.

1. **`clients_list_idx` on `(agency_id, lower(name), id) WHERE archived_at IS NULL`**
   - The list query is `WHERE agency_id = ? AND archived_at IS NULL ORDER BY lower(name), id LIMIT 21`.
     The index stores rows in exactly that order, so Postgres reads 21 entries and stops,
     instead of reading every client and sorting them.
   - The cursor condition `(lower(name), id) > (?, ?)` jumps straight to the right place in
     the same index. That is why the page after row 25,000 costs the same as the first page.
   - `id` is in the index because it breaks ties between clients with the same name, so
     the order is total and a page boundary can never skip or repeat a client.
   - It is partial (`WHERE archived_at IS NULL`) because archived clients are never
     listed. Leaving them out keeps the index smaller.

2. **`clients_name_trgm_idx`, a trigram (GIN) index on `name`**
   - Search is "name contains", `name ILIKE '%ocean%'`. A normal b-tree index cannot help
     when the pattern starts with a wildcard.
   - A trigram index stores every 3-letter piece of every name, so Postgres finds the few
     names containing a rare word without reading the rest.
   - For a common word Postgres instead walks index 1 in order and stops after 21 matches.
     It picks between the two by itself; the plans above show both.
   - It needs the `pg_trgm` extension. It ships with Postgres itself (including the Docker
     image used here), and the main hosted Postgres services allow it.

The existing task index (`tasks_client_due_idx` on `(client_id, due_date, id)`, from Level 1)
serves a client's task list the same way.

## Why cursor pagination, not OFFSET

- `OFFSET 25000` makes Postgres read and throw away 25,000 rows before returning 20. The
  cost grows with the page number: 9 ms at row 25,000, and more the deeper you go.
- A cursor ("the 20 clients after this one") costs the same on every page.
- It also stays correct while data changes. A client added on an earlier page does not
  shift the next page and show a client twice, as it would with OFFSET (there is a test
  for this).

**What it costs:** there are no page numbers and no "page 7 of 2,253". The UI has a
"Load more" button instead. I also left out a total count: `COUNT(*)` reads every matching
row, which is exactly the cost pagination avoids.

## Known limits

- **Short searches.** Trigrams need 3 letters, so a 1–2 letter search that matches little
  reads every listed client: 24 ms at 50,000, 80 ms at 500,000.
- **Matches bunched together in A to Z order.** Postgres guesses that search matches are
  spread evenly through the alphabet. For "ocean", which is always a client's first word,
  every match sits in the middle, so walking the ordered index reads many non-matching
  names first: 9 ms at 50,000. At 500,000 that wrong guess makes the indexed query
  *slower* than no index at all (105 ms against 88 ms).
- **At the required 50,000 every query is under 25 ms.** Past roughly 500,000 clients per
  agency I would change the search itself, not add more indexes:
  - match whole words with Postgres full-text search;
  - or sort search results by relevance instead of by name;
  - or require at least 3 letters.
- **A client renamed while someone is paging can be missed or come back.** The cursor
  remembers a position in A to Z order, and a rename moves the client. Renamed to a name
  before the cursor, it is not in the pages still to load. Renamed to a name after it, it
  shows up again: the UI drops the repeat, so it is listed once. OFFSET has the same kind
  of problem when clients are added or archived, so I accepted this rather than paging
  through a frozen snapshot of the list.
- **Adding the indexes blocks writes to `clients` while they build.** Plain `CREATE INDEX`
  does that: about 0.3 s for both at 100,000 clients, and longer on bigger tables. On a
  large table that is in use I would build them with `CREATE INDEX CONCURRENTLY`, which
  lets writes continue. It cannot run inside a transaction, so the migration runner would
  need a way to run that one file without the transaction it wraps every migration in.
