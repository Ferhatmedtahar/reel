import { createHmac, randomBytes } from 'node:crypto';
import type { AdminMe } from '@app/shared';
import { newId } from '../../common/ids.ts';
import { Config } from '../../config/config.ts';
import { defineProvider, UnauthorizedException } from '../../core/index.ts';
import { AuthRepo } from './auth.repo.ts';
import { hashPasswordSync, verifyPassword, verifyPasswordSync } from './password.ts';

export const SESSION_COOKIE = 'sid';
const DAY_MS = 86_400_000;

export const AuthService = defineProvider('AuthService', (inject) => {
  const config = inject(Config);
  const repo = inject(AuthRepo);

  /** Tokens are stored as an HMAC, so a leaked database alone cannot be replayed as cookies. */
  const hashToken = (token: string) =>
    createHmac('sha256', config.SESSION_SECRET).update(token).digest('hex');

  // Boot: the one admin always matches ADMIN_PASSWORD. Changing the env invalidates old sessions.
  let passwordChangedAtBoot = false;
  let admin = repo.findAdminByEmail(config.ADMIN_EMAIL);
  if (!admin) {
    admin = {
      id: newId(),
      email: config.ADMIN_EMAIL,
      passwordHash: hashPasswordSync(config.ADMIN_PASSWORD),
    };
    repo.insertAdmin({ ...admin, createdAt: Date.now() });
  } else if (!verifyPasswordSync(config.ADMIN_PASSWORD, admin.passwordHash)) {
    admin = { ...admin, passwordHash: hashPasswordSync(config.ADMIN_PASSWORD) };
    repo.updatePasswordHash(admin.id, admin.passwordHash);
    repo.deleteSessionsOfAdmin(admin.id);
    passwordChangedAtBoot = true;
  }
  repo.deleteExpired(Date.now());
  const adminRow = admin;

  return {
    /** Verifies the password and opens a session. Same error for every failure. */
    async login(
      password: string,
    ): Promise<{ token: string; maxAgeSeconds: number; admin: AdminMe }> {
      if (!(await verifyPassword(password, adminRow.passwordHash))) {
        throw new UnauthorizedException('Invalid password');
      }
      const token = randomBytes(32).toString('base64url');
      const ttlMs = config.SESSION_TTL_DAYS * DAY_MS;
      repo.insertSession({
        id: newId(),
        adminId: adminRow.id,
        tokenHash: hashToken(token),
        expiresAt: Date.now() + ttlMs,
      });
      return {
        token,
        maxAgeSeconds: Math.floor(ttlMs / 1000),
        admin: { id: adminRow.id, email: adminRow.email },
      };
    },

    /** Returns the admin for a cookie token, or null when unknown or expired. */
    authenticate(token: string): AdminMe | null {
      const hash = hashToken(token);
      const row = repo.findSession(hash);
      if (!row) return null;
      if (row.expiresAt <= Date.now()) {
        repo.deleteSessionByHash(hash);
        return null;
      }
      return { id: row.adminId, email: row.email };
    },

    logout(token: string): void {
      repo.deleteSessionByHash(hashToken(token));
    },

    /** True when this boot found a different ADMIN_PASSWORD than the stored one. Read once by PrivacyService. */
    passwordChangedAtBoot,
    isSecureCookie: config.PUBLIC_URL.startsWith('https://'),
    trustProxy: config.TRUST_PROXY,
  };
});
