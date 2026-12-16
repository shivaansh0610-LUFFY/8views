import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/lib/passwords.js';

describe('password hashing', () => {
  it('accepts the right password and rejects any other', async () => {
    const stored = await hashPassword('correct horse battery');

    expect(await verifyPassword('correct horse battery', stored)).toBe(true);
    expect(await verifyPassword('correct horse batterY', stored)).toBe(false);
    expect(await verifyPassword('', stored)).toBe(false);
  });

  it('gives the same password a different hash each time (a new random salt)', async () => {
    const first = await hashPassword('same password');
    const second = await hashPassword('same password');

    expect(first).not.toBe(second);
    expect(await verifyPassword('same password', second)).toBe(true);
  });

  it('keeps its settings inside the hash, so they can be changed later', async () => {
    expect(await hashPassword('password')).toMatch(/^scrypt\$16384\$8\$5\$[\w+/=]+\$[\w+/=]+$/);
  });

  it.each([['', 'empty'], ['bcrypt$xyz', 'another algorithm'], ['scrypt$16384$8$5$c2FsdA==$c2hvcnQ=', 'a truncated hash']])(
    'says "no" to a stored value that is not a hash it made (%s: %s)',
    async (stored) => {
      expect(await verifyPassword('password', stored)).toBe(false);
    },
  );
});
