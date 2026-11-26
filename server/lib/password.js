import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const KEYLEN = 64;

/** Hash a password or PIN with scrypt + a per-secret random salt. */
export async function hashSecret(secret, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = await scrypt(String(secret), salt, KEYLEN);
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export async function verifySecret(secret, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const [scheme, salt, digest] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !digest) return false;
  const derived = await scrypt(String(secret), salt, KEYLEN);
  const expected = Buffer.from(digest, 'hex');
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
}

// Pre-computed hash used to equalise timing when an email does not exist.
const DUMMY_HASH = await hashSecret('not-a-real-password');
export const dummyHash = () => DUMMY_HASH;
