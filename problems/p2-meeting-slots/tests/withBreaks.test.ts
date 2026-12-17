import { describe, expect, it } from 'vitest';
import { earliestCommonSlot } from '../src/earliestCommonSlot.js';
import { withBreaks } from '../src/withBreaks.js';
import { block } from './helpers/random.js';

describe('withBreaks (going further): breaks between meetings', () => {
  it('keeps the break before and after other meetings', () => {
    const alice = [block('09:00', '10:00'), block('11:00', '12:00')];
    const bob = [block('12:30', '13:00')];
    // Without breaks, 10:00-11:00 fits an hour exactly.
    expect(earliestCommonSlot([alice, bob], 60)).toEqual(block('10:00', '11:00'));
    // With 10 minutes either side, 10:10-10:50 is left: a 40-minute meeting fits, an hour
    // goes to 13:10, after Bob's meeting.
    const withTen = [alice, bob].map((busy) => withBreaks(busy, 10));
    expect(earliestCommonSlot(withTen, 40)).toEqual(block('10:10', '10:50'));
    expect(earliestCommonSlot(withTen, 60)).toEqual(block('13:10', '14:10'));
  });

  it('only for the people who want them', () => {
    const alice = [block('09:00', '10:00')];
    const bob = [block('10:30', '18:00')];
    expect(earliestCommonSlot([withBreaks(alice, 10), bob], 20)).toEqual(block('10:10', '10:30'));
  });

  it('does not move the start or end of the working day', () => {
    expect(earliestCommonSlot([withBreaks([], 15)], 540)).toEqual(block('09:00', '18:00'));
  });

  it('stops at midnight, ignores 0-minute meetings, and a break of 0 changes nothing', () => {
    expect(withBreaks([block('00:05', '01:00'), block('23:30', '23:55')], 10)).toEqual([
      block('00:00', '01:10'),
      block('23:20', '24:00'),
    ]);
    expect(withBreaks([block('12:00', '12:00')], 10)).toEqual([]);
    expect(withBreaks([block('12:00', '13:00')], 0)).toEqual([block('12:00', '13:00')]);
  });

  it('refuses a break that is not a whole number of minutes, and wrong busy times', () => {
    for (const minutes of [-1, 1.5, NaN]) {
      expect(() => withBreaks([], minutes)).toThrow('The break must be a whole number of minutes');
    }
    expect(() => withBreaks([{ start: 600, end: 500 }], 10)).toThrow(
      'busy[0] ends before it starts',
    );
  });
});
