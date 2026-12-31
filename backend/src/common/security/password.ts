import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);
const ALGORITHM = 'scrypt';
const SALT_BYTES = 16;
const KEY_LENGTH = 64;

/**
 * Hash a password asynchronously via libuv threadpool using Node's scrypt
 * with format `scrypt$<saltHex>$<hashHex>` matching `db/seed.sql`.
 */
export async function hashPassword(password: string): Promise<string> {
  const saltHex = randomBytes(SALT_BYTES).toString('hex');
  const derived = (await scrypt(password, saltHex, KEY_LENGTH)) as Buffer;
  return `${ALGORITHM}$${saltHex}$${derived.toString('hex')}`;
}

/**
 * Async constant-time verification of a password against `scrypt$<saltHex>$<hashHex>`.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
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
    const derived = (await scrypt(password, saltHex, KEY_LENGTH)) as Buffer;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
