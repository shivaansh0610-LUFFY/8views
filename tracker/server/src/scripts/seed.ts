/**
 * Fills the development database with realistic data, for trying the app and measuring speed.
 * REPLACES everything in the database it points at.
 *
 *   npm run seed                      50,000 clients per agency (the default)
 *   npm run seed -- --clients 500000  more
 */
import { parseArgs } from 'node:util';
import { pool } from '../db/pool.js';
import { hashPassword } from '../lib/passwords.js';

// One login per agency, to try the app as each (listed in the README).
const AGENCIES = [
  { name: 'Demo Agency', email: 'demo@demo-agency.test', password: 'demo-password' },
  { name: 'Other Agency', email: 'other@other-agency.test', password: 'other-password' },
];

const FIRST_WORDS = [
  'Acme', 'Blue', 'Ocean', 'Silver', 'Golden', 'Green', 'Red', 'Bright', 'Swift', 'Prime',
  'Global', 'Urban', 'Royal', 'Smart', 'Sun', 'Star', 'Peak', 'River', 'Stone', 'Iron',
  'Crystal', 'Nova', 'Alpha', 'Delta', 'Summit', 'Coral', 'Maple', 'Cedar', 'Falcon', 'Lotus',
  'Horizon', 'Vertex', 'Pixel', 'Quantum', 'Metro', 'Pacific', 'Atlas', 'Orbit', 'Echo', 'Spark',
];
const SECOND_WORDS = [
  'Media', 'Foods', 'Labs', 'Studio', 'Systems', 'Digital', 'Logistics', 'Textiles', 'Pharma',
  'Motors', 'Builders', 'Ventures', 'Capital', 'Solutions', 'Networks', 'Designs', 'Exports',
  'Traders', 'Consulting', 'Health',
];
const SUFFIXES = ['Pvt Ltd', 'Private Limited', 'LLP', 'Ltd', 'Inc', '& Co', 'Group', ''];
const TASK_TITLES = [
  'Kickoff call', 'Write brief', 'Design review', 'Send invoice', 'Monthly report',
  'Social media posts', 'Campaign launch', 'Budget review',
];

const { values: args } = parseArgs({ options: { clients: { type: 'string', default: '50000' } } });
const clientsPerAgency = Number(args.clients);
if (!Number.isInteger(clientsPerAgency) || clientsPerAgency < 1) {
  console.error('--clients must be a positive whole number');
  process.exit(1);
}

const db = await pool.connect();
const started = Date.now();
try {
  await db.query('BEGIN');
  await db.query(
    'TRUNCATE task_dependencies, sessions, users, tasks, clients, agencies RESTART IDENTITY CASCADE',
  );
  // Same "random" data on every run, so measurements can be repeated and compared.
  await db.query('SELECT setseed(0.42)');

  const agencies: { id: number }[] = [];
  for (const agency of AGENCIES) {
    const { rows } = await db.query<{ id: number }>(
      'INSERT INTO agencies (name) VALUES ($1) RETURNING id',
      [agency.name],
    );
    await db.query('INSERT INTO users (agency_id, email, password_hash) VALUES ($1, $2, $3)', [
      rows[0]!.id,
      agency.email,
      await hashPassword(agency.password),
    ]);
    agencies.push(rows[0]!);
  }

  for (const agency of agencies) {
    // Names are made of word lists, so many clients share a name, as in real data.
    // About 20% paused and 10% archived.
    await db.query(
      `INSERT INTO clients (agency_id, name, status, archived_at)
       SELECT $1,
              btrim(w.first[1 + floor(random() * array_length(w.first, 1))::int] || ' ' ||
                    w.second[1 + floor(random() * array_length(w.second, 1))::int] || ' ' ||
                    w.suffix[1 + floor(random() * array_length(w.suffix, 1))::int]),
              CASE WHEN random() < 0.2 THEN 'paused' ELSE 'active' END,
              CASE WHEN random() < 0.1 THEN now() - random() * interval '365 days' END
         FROM generate_series(1, $2),
              (SELECT $3::text[] AS first, $4::text[] AS second, $5::text[] AS suffix) AS w`,
      [agency.id, clientsPerAgency, FIRST_WORDS, SECOND_WORDS, SUFFIXES],
    );
  }

  const demoAgencyId = agencies[0]!.id;

  // A few rare names, to measure a search that matches almost nothing.
  await db.query(
    `INSERT INTO clients (agency_id, name)
     VALUES ($1, 'Zephyr Analytics'), ($1, 'Zephyr Analytics Pvt Ltd'), ($1, 'Zephyr Foods')`,
    [demoAgencyId],
  );

  // Up to 3 tasks for about half the Demo Agency's clients, due from 40 days ago to 80 days ahead.
  await db.query(
    `INSERT INTO tasks (agency_id, client_id, title, due_date, status)
     SELECT c.agency_id, c.id,
            ($2::text[])[1 + floor(random() * array_length($2::text[], 1))::int],
            current_date + (floor(random() * 120) - 40)::int,
            (ARRAY['todo', 'in_progress', 'done'])[1 + floor(random() * 3)::int]
       FROM clients c, generate_series(1, 3)
      WHERE c.agency_id = $1 AND c.archived_at IS NULL AND random() < 0.5`,
    [demoAgencyId, TASK_TITLES],
  );

  // Some tasks need an earlier task of the same client. A link always points from the later
  // task to the earlier one, so there can be no loop. It is only added where the dependency
  // rule already holds: the later task has not started, or the earlier one is done.
  await db.query(
    `INSERT INTO task_dependencies (agency_id, client_id, task_id, depends_on_task_id)
     SELECT later.agency_id, later.client_id, later.id, earlier.id
       FROM tasks later
       JOIN tasks earlier ON earlier.client_id = later.client_id
                         AND (earlier.due_date, earlier.id) < (later.due_date, later.id)
      WHERE later.agency_id = $1
        AND (later.status = 'todo' OR earlier.status = 'done')
        AND random() < 0.3`,
    [demoAgencyId],
  );

  await db.query('COMMIT');
  // ANALYZE: refresh the planner's statistics so it picks plans based on the new data.
  // VACUUM: also moves rows the trigram index buffered during the bulk insert into the
  // index proper; until then searches scan that buffer and measurements wobble.
  await db.query('VACUUM ANALYZE clients');
  await db.query('VACUUM ANALYZE tasks');
  await db.query('VACUUM ANALYZE task_dependencies');

  const { rows: counts } = await db.query<{ clients: string; tasks: string; links: string }>(
    `SELECT (SELECT count(*) FROM clients) AS clients, (SELECT count(*) FROM tasks) AS tasks,
            (SELECT count(*) FROM task_dependencies) AS links`,
  );
  console.log(
    `Seeded ${counts[0]!.clients} clients, ${counts[0]!.tasks} tasks and ` +
      `${counts[0]!.links} dependencies in ${((Date.now() - started) / 1000).toFixed(1)}s.`,
  );
  console.log('Log in as:');
  for (const agency of AGENCIES) {
    console.log(`  ${agency.name.padEnd(14)} ${agency.email} / ${agency.password}`);
  }
} catch (err) {
  await db.query('ROLLBACK');
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  db.release();
  await pool.end();
}
