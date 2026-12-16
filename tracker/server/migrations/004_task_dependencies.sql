-- Task dependencies (Problem 4, Level 3).
-- One row means "task_id needs depends_on_task_id": task_id cannot start until
-- depends_on_task_id is done.

-- Lets a dependency name a task together with its client and agency; see the keys below.
ALTER TABLE tasks ADD UNIQUE (id, client_id, agency_id);

CREATE TABLE task_dependencies (
  agency_id          integer NOT NULL,
  client_id          integer NOT NULL,
  task_id            integer NOT NULL,
  depends_on_task_id integer NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  -- The same link twice would mean nothing more.
  PRIMARY KEY (task_id, depends_on_task_id),
  CHECK (task_id <> depends_on_task_id),
  -- Both tasks must belong to the row's client, and so to its agency. The database itself
  -- refuses a link between two clients' tasks, or two agencies', whatever the code does.
  FOREIGN KEY (task_id, client_id, agency_id) REFERENCES tasks (id, client_id, agency_id),
  FOREIGN KEY (depends_on_task_id, client_id, agency_id) REFERENCES tasks (id, client_id, agency_id)
);
-- Longer loops (A needs B, B needs C, C needs A) cannot be refused by a constraint: the
-- code checks for them before adding a link (src/lib/dependencyGraph.ts).

-- "Which tasks need this one?", asked before a done task is reopened.
-- (The primary key already answers "which tasks does this one need?".)
CREATE INDEX task_dependencies_depends_on_idx ON task_dependencies (depends_on_task_id);
