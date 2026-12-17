/**
 * Due dates are calendar days ('YYYY-MM-DD'). Never pass one to `new Date('2026-12-20')`:
 * that is read as midnight UTC, which is still 19 December in the Americas.
 * Build the date from its parts instead, which uses the browser's own time zone.
 */
function parseCalendarDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  // setFullYear, not new Date(year, …): that reads the years 0–99 as 1900–1999.
  const date = new Date(2000, 0, 1);
  date.setFullYear(year!, month! - 1, day!);
  return date;
}

/** '2026-12-20' → '20 Dec 2026' (in the browser's locale). */
export function formatDueDate(value: string): string {
  return parseCalendarDate(value).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** Today in the user's own time zone, as 'YYYY-MM-DD'. */
export function todayAsCalendarDate(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * Overdue: not done, and due before today (the browser's today, unless another day is given).
 * 'YYYY-MM-DD' strings sort the same way as the dates they stand for.
 */
export function isOverdue(dueDate: string, isDone: boolean, today = todayAsCalendarDate()): boolean {
  return !isDone && dueDate < today;
}
