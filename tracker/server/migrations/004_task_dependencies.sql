-- Task dependencies (Problem 4, Level 3).
-- One row means "task_id needs depends_on_task_id": task_id cannot start until
-- depends_on_task_id is done.
CREATE TABLE task_dependencies (
  agency_id          integer NOT NULL,
  task_id            integer NOT NULL,
  depends_on_task_id integer NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  -- The same link twice would mean nothing more.
  PRIMARY KEY (task_id, depends_on_task_id),
  CHECK (task_id <> depends_on_task_id),
  -- Both tasks must belong to the row's agency, so the database itself refuses a link
  -- between two agencies' tasks, whatever the code does.
  FOREIGN KEY (task_id, agency_id) REFERENCES tasks (id, agency_id),
  FOREIGN KEY (depends_on_task_id, agency_id) REFERENCES tasks (id, agency_id)
);
-- Longer loops (A needs B, B needs C, C needs A) cannot be refused by a constraint: the
-- code checks for them before adding a link (src/lib/dependencyGraph.ts).

-- "Which tasks need this one?", asked before a done task is reopened.
-- (The primary key already answers "which tasks does this one need?".)
CREATE INDEX task_dependencies_depends_on_idx ON task_dependencies (depends_on_task_id);
