import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      // Tests use their own database (created by docker/init-test-db.sql), never the dev one.
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? 'postgres://tracker:tracker@localhost:5433/tracker_test',
    },
    setupFiles: ['tests/setup.ts'],
    // Test files share one database, so run them one at a time.
    fileParallelism: false,
  },
});
