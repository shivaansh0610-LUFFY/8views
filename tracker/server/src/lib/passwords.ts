import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

/**
 * Passwords are stored as a scrypt hash, never as text. scrypt is slow and needs a lot of
 * memory on purpose: someone who steals the users table must pay that cost for every guess.
 *
 * These settings are one of OWASP's recommended minimums for scrypt (N=2^14, r=8, p=5):
 * 16 MiB and about 0.1 s per hash. They are saved inside each hash, so they can be raised
 * later and passwords hashed with the old settings still verify.
 */
const SETTINGS = { N: 2 ** 14, r: 8, p: 5 };
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

/** Returns "scrypt$N$r$p$salt$hash", with the salt and hash in base64. */
export async function hashPassword(password: string): Promise<string> {
  // A new random salt per password: two users with the same password get different hashes.
  const salt = randomBytes(SALT_LENGTH);
  const hash = await deriveKey(password, salt, SETTINGS);
  const { N, r, p } = SETTINGS;
  return ['scrypt', N, r, p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [algorithm, N, r, p, salt, hash] = storedHash.split('$');
  if (algorithm !== 'scrypt' || salt === undefined || hash === undefined) return false;

  const expected = Buffer.from(hash, 'base64');
  if (expected.length !== KEY_LENGTH) return false;

  const actual = await deriveKey(password, Buffer.from(salt, 'base64'), {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  });
  // timingSafeEqual takes the same time however many bytes match, so the response time
  // cannot be used to work out the hash byte by byte.
  return timingSafeEqual(actual, expected);
}

function deriveKey(password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> {
  // The callback version runs on a worker thread, so a login does not freeze other requests.
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, options, (err, key) => (err ? reject(err) : resolve(key)));
  });
}
