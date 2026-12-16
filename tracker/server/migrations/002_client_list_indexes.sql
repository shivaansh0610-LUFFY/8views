-- Indexes for the client list (GET /api/clients). Measurements: docs/performance.md.

-- 1. The list itself:
--      WHERE agency_id = ? AND archived_at IS NULL ORDER BY lower(name), id LIMIT 21
--    The index holds exactly that order, so Postgres reads the first 21 entries and stops,
--    instead of reading every client and sorting them. The cursor condition
--    (lower(name), id) > (?, ?) jumps straight to the right place in the same index,
--    so a page deep in the list costs the same as the first one.
--    Partial (WHERE archived_at IS NULL): archived clients are never listed, so they
--    are left out, which keeps the index smaller.
CREATE INDEX clients_list_idx
  ON clients (agency_id, lower(name), id)
  WHERE archived_at IS NULL;

-- 2. Search: name ILIKE '%ocean%'. A normal (b-tree) index cannot help when the pattern
--    starts with a wildcard. A trigram index stores every 3-letter piece of each name
--    ("oce", "cea", "ean", ...), so Postgres can find the few names that contain a rare
--    word without reading them all. For a common word, Postgres instead walks index 1 in
--    order and stops after 21 matches; it picks between the two by itself.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX clients_name_trgm_idx
  ON clients USING gin (name gin_trgm_ops)
  WHERE archived_at IS NULL;
