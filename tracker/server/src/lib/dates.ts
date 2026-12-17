/**
 * True for a real calendar day written as YYYY-MM-DD, such as 2028-02-29.
 * False for the wrong format and for days that do not exist, such as 2027-02-29 or 2026-04-31.
 *
 * Builds the date in UTC and checks it did not roll over: 30 February silently becomes
 * 2 March, so the parts would no longer match what was sent.
 */
export function isRealCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  // The calendar has no year 0 (1 BC is followed by AD 1), and Postgres rejects it.
  if (year < 1) return false;

  // setUTCFullYear, not Date.UTC: Date.UTC reads the years 0–99 as 1900–1999.
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);

  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/**
 * Today's date in UTC, as 'YYYY-MM-DD'. Only a fallback: "today" depends on where the person
 * looking is (it is already tomorrow in India while it is still today in London), so the web
 * app sends its own date wherever "today" matters.
 */
export function todayInUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}
