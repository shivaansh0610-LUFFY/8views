import { describe, expect, it } from 'vitest';
import { countOf, daysLate } from './overdue';

describe('daysLate', () => {
  it('says "day" for one day and "days" otherwise', () => {
    expect(daysLate(1)).toBe('1 day late');
    expect(daysLate(2)).toBe('2 days late');
    expect(daysLate(41)).toBe('41 days late');
  });

  it('groups the digits of a large number the way the browser does', () => {
    expect(daysLate(1200)).toBe(`${(1200).toLocaleString()} days late`);
  });
});

describe('countOf', () => {
  it('makes the noun plural except for exactly one', () => {
    expect(countOf(1, 'task')).toBe('1 task');
    expect(countOf(0, 'task')).toBe('0 tasks');
    expect(countOf(3, 'client')).toBe('3 clients');
  });
});
