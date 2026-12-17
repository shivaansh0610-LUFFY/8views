import { describe, expect, it } from 'vitest';
import { formatDueDate, isOverdue, todayAsCalendarDate } from './dates';

describe('formatDueDate', () => {
  it('runs in a time zone where the naive approach shows the wrong day', () => {
    // Guard: if this fails, TZ is not set and the next test proves nothing.
    expect(new Date('2026-12-20').getDate()).toBe(19);
  });

  it('shows the same calendar day that was stored', () => {
    const formatted = formatDueDate('2026-12-20');

    expect(formatted).toContain('20');
    expect(formatted).not.toContain('19');
  });

  it('handles the first day of a year', () => {
    expect(formatDueDate('2027-01-01')).toContain('2027');
  });

  it('shows a year from 1 to 99 as itself, not as 1900-something', () => {
    expect(formatDueDate('0050-03-01')).not.toContain('1950');
  });
});

describe('isOverdue', () => {
  it('is overdue when the due date is before today and the task is not done', () => {
    expect(isOverdue('2000-01-01', false)).toBe(true);
  });

  it('is never overdue once done', () => {
    expect(isOverdue('2000-01-01', true)).toBe(false);
  });

  it('is not overdue on the due date itself', () => {
    expect(isOverdue(todayAsCalendarDate(), false)).toBe(false);
  });

  it('measures against the day given, when there is one', () => {
    expect(isOverdue('2027-01-09', false, '2027-01-10')).toBe(true);
    expect(isOverdue('2027-01-10', false, '2027-01-10')).toBe(false);
    expect(isOverdue('2999-01-01', false, '3000-01-01')).toBe(true);
  });
});
