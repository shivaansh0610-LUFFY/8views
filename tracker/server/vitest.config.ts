import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      // Tests use their own database (created by docker/init-test-db.sql), never the dev one.
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? 'postgres://tracker:tracker@localhost:5433/tracker_test',
      // Not UTC: from 18:30 UTC to midnight it is already the next day here. A test that
      // expects a UTC date only proves something where the local date can differ.
      TZ: 'Asia/Kolkata',
    },
    setupFiles: ['tests/setup.ts'],
    // Test files share one database, so run them one at a time.
    fileParallelism: false,
  },
});
