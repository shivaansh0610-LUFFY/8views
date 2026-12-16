import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      // Behind UTC, so a due date parsed as UTC midnight would show as the day before.
      // The date tests only prove something in a time zone like this.
      TZ: 'America/Los_Angeles',
    },
  },
});
