import { eq, lt } from 'drizzle-orm';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { adminSessions, adminUsers } from '../../database/schema.ts';

export interface AdminRow {
  id: string;
  email: string;
  passwordHash: string;
}

export const AuthRepo = defineProvider('AuthRepo', (inject) => {
  const { db } = inject(Db);
  return {
    findAdminByEmail(email: string): AdminRow | undefined {
      return db.select().from(adminUsers).where(eq(adminUsers.email, email)).get();
    },
    insertAdmin(row: AdminRow & { createdAt: number }): void {
      db.insert(adminUsers).values(row).run();
    },
    updatePasswordHash(adminId: string, passwordHash: string): void {
      db.update(adminUsers).set({ passwordHash }).where(eq(adminUsers.id, adminId)).run();
    },
    insertSession(row: {
      id: string;
      adminId: string;
      tokenHash: string;
      expiresAt: number;
    }): void {
      db.insert(adminSessions).values(row).run();
    },
    /** Joins the session to its admin. Undefined when the token is unknown. */
    findSession(tokenHash: string) {
      return db
        .select({
          sessionId: adminSessions.id,
          expiresAt: adminSessions.expiresAt,
          adminId: adminUsers.id,
          email: adminUsers.email,
        })
        .from(adminSessions)
        .innerJoin(adminUsers, eq(adminUsers.id, adminSessions.adminId))
        .where(eq(adminSessions.tokenHash, tokenHash))
        .get();
    },
    deleteSessionByHash(tokenHash: string): void {
      db.delete(adminSessions).where(eq(adminSessions.tokenHash, tokenHash)).run();
    },
    deleteSessionsOfAdmin(adminId: string): void {
      db.delete(adminSessions).where(eq(adminSessions.adminId, adminId)).run();
    },
    deleteExpired(now: number): void {
      db.delete(adminSessions).where(lt(adminSessions.expiresAt, now)).run();
    },
  };
});
