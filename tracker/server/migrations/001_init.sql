-- An agency is a tenant. Every row that belongs to an agency carries agency_id,
-- so every query can be, and must be, filtered by it.
CREATE TABLE agencies (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE clients (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  agency_id   integer NOT NULL REFERENCES agencies (id),
  name        text NOT NULL CHECK (btrim(name) <> ''),
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  -- Archiving hides a client without deleting it. NULL means "not archived";
  -- a timestamp also records when it happened.
  archived_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  -- Lets tasks reference (client id, agency id) as a pair; see the foreign key on tasks.
  UNIQUE (id, agency_id)
);

CREATE TABLE tasks (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  agency_id  integer NOT NULL,
  client_id  integer NOT NULL,
  title      text NOT NULL CHECK (btrim(title) <> ''),
  -- DATE, not timestamp: a due date is a calendar day, with no time or time zone.
  due_date   date NOT NULL,
  status     text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- The pair must match a client of the SAME agency, so the database itself refuses
  -- a task whose agency differs from its client's agency, whatever the code does.
  FOREIGN KEY (client_id, agency_id) REFERENCES clients (id, agency_id),
  UNIQUE (id, agency_id)
);

-- A client's task list is "WHERE client_id = ? ORDER BY due_date, id".
-- This index answers it directly, without scanning or sorting every task.
CREATE INDEX tasks_client_due_idx ON tasks (client_id, due_date, id);
