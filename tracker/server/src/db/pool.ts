import pg from 'pg';
import { config } from '../config.js';

// Postgres DATE columns (type id 1082) hold a calendar day with no time zone.
// By default `pg` turns them into a JS Date at local midnight, which can shift the
// day by one when the server's time zone changes. Keep them as 'YYYY-MM-DD' strings.
const DATE_TYPE_ID = 1082;
pg.types.setTypeParser(DATE_TYPE_ID, (value) => value);

export const pool = new pg.Pool({ connectionString: config.databaseUrl });

// If the database drops an idle connection (restart, network blip), the pool emits 'error'.
// With no listener, Node treats that as an unhandled error and kills the whole API.
// Log it instead: the pool discards that connection and opens a fresh one on the next query.
pool.on('error', (err) => {
  console.error('Database connection lost:', err.message);
});
