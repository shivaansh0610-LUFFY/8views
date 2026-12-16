# Task dependencies

Problem 4, Level 3: a task can depend on other tasks; it cannot be marked `in_progress` until
they are `done`. Dependencies that loop (A needs B, B needs A) are rejected.

## The rule

> **A task that is in progress or done has all the tasks it needs done.**

I wrote the brief's rule as one statement about the data that must always hold. Four kinds
of change could break it, and the server checks each one (`src/services/tasks.ts`):

| Change | Refused when | Example message |
|---|---|---|
| 1. Start a task (`in_progress`) | A task it needs is not done | "Design" cannot start until "Write brief" is done |
| 1. Finish a task (`done`) | The same | "Design" cannot be marked done until "Write brief" is done |
| 2. Reopen a done task (back to `todo` or `in_progress`) | A task that needs it has started | "Write brief" cannot be reopened: "Design" needs it and has already started. Move that task back to To do first |
| 3. Make a started task need another task | That task is not done | "Design" has already started, so it cannot wait for "Launch", which is not done |
| Add a link that closes a loop | Always | That would make a loop: "C" needs "A", "A" needs "B", and "B" needs "C" |

Why each rule beyond the brief's literal one:

- **Done is blocked too.** Otherwise the rule is skipped by going straight from To do to Done.
- **Reopening is blocked while a task that needs it has started.** Otherwise the rule is
  dodged in three steps: finish A, start B, reopen A. B would then be in progress while A is
  not done.
- **A started task cannot newly wait for an unfinished task.** Same reason, from the other side.

A refused change answers 409 with a code (`WAITING_FOR_TASKS`, `NEEDED_BY_STARTED_TASKS`,
`TASK_ALREADY_STARTED`, `DEPENDENCY_LOOP`) and a message that names the tasks. The web app
shows that message under the task. The UI does not repeat the rules: they live in one place,
the server.

## Assumptions

- **A task can only need tasks of the same client.** The brief does not say. Allowing other
  clients raises questions it does not answer: what about a task whose needed task belongs to
  a client that is later archived, and hidden? Keeping it within one client keeps every
  dependency visible on one page.
  - The database refuses a link between two clients' tasks too (see below), so the rule holds
    even for data written outside this code.
- **Renaming a task or changing its due date is always allowed**, even while it waits.
- **A new task needs nothing**, so it can be created with any status.

## Finding loops

Adding "A needs B" makes a loop exactly when B already leads back to A: B needs … needs A.
So before adding the link, the server searches from B along the existing "needs" links. If
it reaches A, the link is refused, and the chain it found is the loop that the message lists.

- **Where:** `findDependencyChain` in `src/lib/dependencyGraph.ts`. It is a pure function, so
  it is tested without a database (`tests/dependencyGraph.test.ts`).
- **How:** depth-first search, with its own stack instead of recursion, so a chain of 100,000
  tasks cannot overflow the call stack (there is a test). Each task is visited at most once,
  so a diamond (two tasks that both need a third) is neither searched twice nor mistaken
  for a loop.
- **Cost:** O(T + L) time and memory for one client's T tasks and L links, once per link
  added. Changing a status costs two indexed queries and no search.
- **Why in TypeScript, not SQL:** Postgres could follow the links with a recursive query.
  A plain function is easier to read and test, and one client's links are few, so loading
  them all is cheap.

## Two requests at the same moment

Each check reads the data and then writes. Two requests running at the same time could both
pass their check before either writes:

- "A needs B" and "B needs A" would each find no loop, and both be saved.
- "Start Design" and "reopen Write brief" would each find the other task unchanged.

So every change these rules depend on (a status, a new link) runs in a transaction that first
locks the task's client row (`SELECT … FOR UPDATE`). A second change for the same client waits
until the first commits, then checks against its result. Different clients never wait for each
other.

Both cases have tests that send the two requests together. To check those tests themselves,
I ran them without the lock: they failed 9 times out of 10. With the lock they passed 13 out
of 13.

Removing a link takes the same lock. It cannot break the rule or create a loop, but without
the lock the client could be archived halfway through.

## In the database

`migrations/004_task_dependencies.sql`, one row per link:

- **Primary key `(task_id, depends_on_task_id)`.** The same link cannot be stored twice;
  adding it again changes nothing. The key also answers "which tasks does this one need?".
- **`CHECK (task_id <> depends_on_task_id)`.** A task cannot need itself.
- **Both tasks are referenced as `(task id, client id, agency id)`**, with the row's own client
  and agency. So the database refuses a link between two clients' tasks, or two agencies',
  whatever the code does. (That needs `tasks` to have a unique key on those three columns,
  which the migration adds.)
- **An index on `depends_on_task_id`.** Answers "which tasks need this one?", asked before
  reopening a task.

Longer loops cannot be refused by a constraint, so the code checks for them.

## Known limits

- **One change at a time per client.** All task changes for one client wait for each other.
  A change takes milliseconds, so this only matters with many people editing one client's
  tasks at once.
- **The loop check loads all of a client's links.** That is fine for hundreds of tasks. For
  very large graphs I would follow the links in SQL with a recursive query, or keep a stored
  order of the tasks and update it as links are added.
- **The UI offers every other task in "Needs…"** and lets the server refuse loops, rather
  than hiding the choices that would be refused. Simpler, and the message explains why.
