# Login, and keeping agencies apart

Problem 4, Level 3: two agencies use the same app and database; agency A must never see
agency B's clients or tasks, even by guessing an id in the URL.

## How it is guaranteed

Five layers. Each one alone would stop most mistakes; together a leak needs all of them to fail.

1. **The agency comes only from the session.**
   - `middleware/requireAuth.ts` looks up the session cookie and records the logged-in user
     and their agency on the request.
   - Services get the agency id from there (`agencyIdOf(req)`) and from nowhere else.
   - No URL, body field or header names an agency. The schemas reject unknown fields, so a
     request cannot slip one in (`{"agencyId": 2}` is a 400).

2. **Every query filters by that agency.**
   - Every repo function takes `agencyId` as its first argument, and every SQL statement on
     clients, tasks or task dependencies has `agency_id = $n` in its `WHERE`.
   - A query that follows a dependency to the task at its other end filters both tables. So
     even a link between two agencies that got past layer 4 would not show the other
     agency's task.
   - A client or task that exists, but belongs to another agency, is simply not found.

3. **Another agency's id gets exactly the same answer as an id that does not exist.**
   - Both are `404 { code: "NOT_FOUND", message: "Client not found" }`, not 403.
   - A 403 would confirm "this id exists, it just isn't yours". With a 404 a guesser learns
     nothing, not even how many clients other agencies have.

4. **The database refuses cross-agency links, whatever the code does.**
   - Tasks reference their client by the pair `(client_id, agency_id)`
     (`migrations/001_init.sql`). Task dependencies name both tasks as `(task id, client id, agency id)`.
   - So a task of agency B pointing at a client of agency A cannot be stored. A bug in the
     code would surface as an error, not as a leak.

5. **Logged in by default.**
   - `app.use('/api', requireAuth)` is one line in `app.ts` that covers every API route except
     `/api/health` and `/api/auth/*`.
   - A route added later is protected without anyone having to remember to protect it.
   - Before logging in, even an unknown route answers 401, so nobody can find out which
     routes exist.

### How I checked

- **`tests/isolation.test.ts`.**
  - Agency B sends every request that takes an id, using agency A's real ids.
  - Each answer must equal, byte for byte, the answer for an id that does not exist.
  - A's data must be unchanged afterwards.
  - Lists and searches show only the caller's own clients, even with a cursor copied from
    the other agency's list.
  - A direct SQL insert of a cross-agency task is refused by the database.
  - With the database's foreign keys dropped inside a transaction that is rolled back,
    links planted between the two agencies still show neither agency the other's task. This
    covers the overdue list's "waiting for" and the dependency rules' error messages.
- **`tests/auth.test.ts`.**
  - Every protected route answers 401 with no cookie, an empty cookie, a made-up token, an
    expired session, or a token used after logout.
  - A change sent by another site, or by a sibling subdomain, is refused with 403.
- **Checking the tests themselves.** I removed the agency filter from one query at a time
  (`findClient`, then `updateTask`), and the isolation tests failed both times.
  - With `findClient` broken, creating a task for another agency's client still did not
    leak: the database's composite key refused the insert (layer 4).

## Login

| | Choice | Why |
|---|---|---|
| Accounts | Signing up creates a new agency and its first user. A user belongs to one agency | The brief's "two agencies"; a reviewer can create both in a minute |
| Passwords | scrypt (built into Node), random salt per password, settings stored in each hash | Slow and memory-hard on purpose, so a stolen users table is expensive to crack. No native module to install. Settings in the hash mean they can be raised later without breaking old passwords |
| Sessions | A random 256-bit token in a cookie; the database stores only its SHA-256 hash; 7 days | Logging out deletes the row, so a copied token stops working at once. A stolen sessions table cannot be used to log in |
| Cookie | `HttpOnly`, `SameSite=Lax`, `Path=/api`, and `Secure` on every host but `localhost` | Page scripts cannot read the token, so an XSS bug cannot steal it. `Secure` does not depend on someone setting `NODE_ENV=production`; it is off only on `localhost`, where development runs over plain http |
| Requests from other websites (CSRF) | `SameSite=Lax`, and a request that changes data must be labelled `Sec-Fetch-Site: same-origin` by the browser, if it is labelled at all (`middleware/sameOrigin.ts`) | `SameSite` stops other sites, but a sibling subdomain (`evil.example.com` next to `app.example.com`) counts as the same site. Browsers label every request with who sent it, and pages cannot change the label. I first compared `Origin` with `Host` instead, but the development proxy rewrites `Host`, so the app's own login was refused; so do many production proxies |
| Wrong login | One answer for an unknown email and a wrong password: "Email or password is incorrect" | Does not say which part was wrong |

**Why server-side sessions and not JWT.** A JWT is checked without the database, which is its
advantage. But logging out cannot cancel it before it expires unless you keep a list of
cancelled tokens, which is a database lookup again. Every request here already reads the
database, so one more indexed lookup costs nothing noticeable. In return:

- logout really ends the session;
- there is no signing secret to manage or leak.

**Concurrent sign-ups with one email.** Two sign-ups at the same moment would both pass an
"is this email taken?" check. So the unique index on `lower(email)` decides instead: one sign-up
succeeds, the other gets 409. Its new agency is rolled back with it, not left behind empty.
There is a test for this.

## Known limits

- **Guessing passwords is not slowed down.** There is no limit on login attempts per email
  or per IP address. This is exactly the situation in Problem 1 (many logins in a short
  time), and its live detector would plug in at `POST /api/auth/login`.
- **Sign-up reveals whether an email has an account** ("already exists"). Hiding that needs
  email verification: answer "check your inbox" either way. For the same reason, logging in
  with an unknown email is not padded to take as long as a wrong password.
- **No email verification, password reset, invite flow or roles.** Every user of an agency
  can do everything.
- **Data from before login existed has no users.** A database used with Levels 1–2 keeps its
  "Demo Agency" clients, but nobody can log in to them. `npm run seed` replaces that sample
  data and creates a login for each agency. A real upgrade would need a way to invite the
  first user of an existing agency.
- **The isolation rests on the code filtering correctly (layers 2 and 3) plus the foreign
  keys (layer 4).** Postgres row-level security would add a further layer: the database
  itself would hide other agencies' rows even from a query that forgot its filter.
  - It needs every request to run in a transaction that first sets the agency, and a
    database role that is neither a superuser nor the tables' owner, because both skip the
    policies.
  - I left it out to keep the code simple. It is the first thing I would add for real
    customer data.
