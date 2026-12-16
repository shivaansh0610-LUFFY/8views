/**
 * True for a real calendar day written as YYYY-MM-DD, such as 2028-02-29.
 * False for the wrong format and for days that do not exist, such as 2027-02-29 or 2026-04-31.
 *
 * Builds the date in UTC and checks it did not roll over: Date.UTC(2026, 1, 30) silently
 * becomes 2 March, so the parts would no longer match what was sent.
 */
export function isRealCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}
