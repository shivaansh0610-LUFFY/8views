-- Login (Problem 4, Level 3).
-- A user belongs to exactly one agency. The agency a request acts for is always the
-- logged-in user's agency, looked up from the session; never a value the request sends.
CREATE TABLE users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  agency_id     integer NOT NULL REFERENCES agencies (id),
  email         text NOT NULL,
  -- A scrypt hash with its own salt and settings (src/lib/passwords.ts), never the password.
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- One account per email, whatever the capital letters: Bob@x.com and bob@x.com are one person.
-- Also serves the login lookup, WHERE lower(email) = lower(?).
CREATE UNIQUE INDEX users_email_idx ON users (lower(email));

-- A logged-in browser holds a random token in a cookie. Only the token's SHA-256 hash is
-- stored, so someone who reads this table still cannot use a row to log in.
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Finds a user's sessions, to clear their expired ones when they log in.
CREATE INDEX sessions_user_idx ON sessions (user_id);
