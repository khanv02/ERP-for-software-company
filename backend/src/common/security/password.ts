import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const ALGORITHM = 'scrypt';
const SALT_BYTES = 16;
const KEY_LENGTH = 64;

/**
 * Hash a password using Node's scrypt with format `scrypt$<saltHex>$<hashHex>`.
 * Matches `db/seed.sql` and `db/migrate.mjs` exactly (`scryptSync(password, saltHex, 64)`).
 */
export function hashPassword(password: string): string {
  const saltHex = randomBytes(SALT_BYTES).toString('hex');
  const hashHex = scryptSync(password, saltHex, KEY_LENGTH).toString('hex');
  return `${ALGORITHM}$${saltHex}$${hashHex}`;
}

/**
 * Constant-time verification of a password against a `scrypt$<saltHex>$<hashHex>` hash.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;

  const [algo, saltHex, hashHex] = parts;
  if (algo !== ALGORITHM || !saltHex || !hashHex || hashHex.length % 2 !== 0) {
    return false;
  }

  try {
    const expected = Buffer.from(hashHex, 'hex');
    if (expected.length !== KEY_LENGTH) return false;
    const derived = scryptSync(password, saltHex, KEY_LENGTH);
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
