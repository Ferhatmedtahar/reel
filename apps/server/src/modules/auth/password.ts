import { randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';

const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 32;

const format = (salt: Buffer, key: Buffer) =>
  `scrypt:${N}:${R}:${P}:${salt.toString('hex')}:${key.toString('hex')}`;

export function hashPasswordSync(plain: string): string {
  const salt = randomBytes(16);
  return format(salt, scryptSync(plain, salt, KEYLEN, { N, r: R, p: P }));
}

function parse(stored: string) {
  const [alg, n, r, p, salt, key] = stored.split(':');
  if (alg !== 'scrypt' || !n || !r || !p || !salt || !key) return null;
  return {
    n: Number(n),
    r: Number(r),
    p: Number(p),
    salt: Buffer.from(salt, 'hex'),
    key: Buffer.from(key, 'hex'),
  };
}

export function verifyPasswordSync(plain: string, stored: string): boolean {
  const s = parse(stored);
  if (!s) return false;
  const actual = scryptSync(plain, s.salt, s.key.length, { N: s.n, r: s.r, p: s.p });
  return timingSafeEqual(actual, s.key);
}

/** Async so a login does not block the event loop for the ~50 ms scrypt takes. */
export function verifyPassword(plain: string, stored: string): Promise<boolean> {
  const s = parse(stored);
  if (!s) return Promise.resolve(false);
  return new Promise((resolve) => {
    scrypt(plain, s.salt, s.key.length, { N: s.n, r: s.r, p: s.p }, (err, actual) =>
      resolve(!err && timingSafeEqual(actual, s.key)),
    );
  });
}
