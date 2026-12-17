/** 1 → '1 day late', 41 → '41 days late'. */
export function daysLate(days: number): string {
  return `${days.toLocaleString()} ${days === 1 ? 'day' : 'days'} late`;
}

/** (1, 'task') → '1 task', (3, 'client') → '3 clients'. */
export function countOf(count: number, noun: string): string {
  return `${count.toLocaleString()} ${count === 1 ? noun : `${noun}s`}`;
}
