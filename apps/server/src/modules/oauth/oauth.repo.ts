import type { AuditEntry, Page } from '@app/shared';
import { and, desc, eq, gt, isNull, lt, or, sql } from 'drizzle-orm';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { decodeCursor, keysetBefore, toPage } from '../../database/keyset.ts';
import { apiTokens, mcpAudit, oauthClients, oauthCodes } from '../../database/schema.ts';

export type ClientRow = typeof oauthClients.$inferSelect;
export type CodeRow = typeof oauthCodes.$inferSelect;
export type TokenRow = typeof apiTokens.$inferSelect;
export type AuditRow = typeof mcpAudit.$inferSelect;

export const OAuthRepo = defineProvider('OAuthRepo', (inject) => {
  const { db } = inject(Db);
  return {
    insertClient(row: ClientRow): void {
      db.insert(oauthClients).values(row).run();
    },
    findClient(id: string): ClientRow | undefined {
      return db.select().from(oauthClients).where(eq(oauthClients.id, id)).get();
    },
    touchClient(id: string, at: number): void {
      db.update(oauthClients).set({ lastUsedAt: at }).where(eq(oauthClients.id, id)).run();
    },
    deleteClient(id: string): boolean {
      return db.delete(oauthClients).where(eq(oauthClients.id, id)).run().changes > 0;
    },
    /** Clients that logged in at least once, with how many logins are still alive. */
    clientsOf(adminId: string, now: number) {
      return db
        .select({
          id: oauthClients.id,
          name: oauthClients.name,
          createdAt: oauthClients.createdAt,
          lastUsedAt: oauthClients.lastUsedAt,
          activeGrants: sql<number>`count(distinct case when ${apiTokens.kind} = 'refresh'
            and ${apiTokens.revokedAt} is null and ${apiTokens.usedAt} is null
            and ${apiTokens.expiresAt} > ${now} then ${apiTokens.familyId} end)`,
        })
        .from(oauthClients)
        .innerJoin(apiTokens, eq(apiTokens.clientId, oauthClients.id))
        .where(eq(apiTokens.adminId, adminId))
        .groupBy(oauthClients.id)
        .orderBy(desc(oauthClients.createdAt))
        .all();
    },
    /** Unused registrations pile up (every client registers itself); drop the stale ones. */
    deleteStaleClients(before: number): void {
      db.delete(oauthClients)
        .where(
          and(
            lt(oauthClients.createdAt, before),
            isNull(oauthClients.lastUsedAt),
            sql`not exists (select 1 from ${apiTokens} where ${apiTokens.clientId} = ${oauthClients.id})`,
          ),
        )
        .run();
    },

    insertCode(row: CodeRow): void {
      db.insert(oauthCodes).values(row).run();
    },
    /** Marks the code used and returns it, in one statement: two concurrent exchanges cannot both win. */
    consumeCode(codeHash: string, now: number): CodeRow | undefined {
      return db
        .update(oauthCodes)
        .set({ usedAt: now })
        .where(and(eq(oauthCodes.codeHash, codeHash), isNull(oauthCodes.usedAt)))
        .returning()
        .get();
    },
    findCode(codeHash: string): CodeRow | undefined {
      return db.select().from(oauthCodes).where(eq(oauthCodes.codeHash, codeHash)).get();
    },
    deleteExpiredCodes(now: number): void {
      db.delete(oauthCodes).where(lt(oauthCodes.expiresAt, now)).run();
    },

    insertToken(row: TokenRow): void {
      db.insert(apiTokens).values(row).run();
    },
    findTokenByHash(hash: string): TokenRow | undefined {
      return db.select().from(apiTokens).where(eq(apiTokens.tokenHash, hash)).get();
    },
    findToken(id: string): TokenRow | undefined {
      return db.select().from(apiTokens).where(eq(apiTokens.id, id)).get();
    },
    /** Marks a refresh token used; false when it already was (a replay). */
    useRefresh(id: string, now: number): boolean {
      return (
        db
          .update(apiTokens)
          .set({ usedAt: now })
          .where(and(eq(apiTokens.id, id), isNull(apiTokens.usedAt)))
          .run().changes > 0
      );
    },
    touchToken(id: string, now: number): void {
      db.update(apiTokens).set({ lastUsedAt: now }).where(eq(apiTokens.id, id)).run();
    },
    revokeToken(id: string, now: number): void {
      db.update(apiTokens)
        .set({ revokedAt: now })
        .where(and(eq(apiTokens.id, id), isNull(apiTokens.revokedAt)))
        .run();
    },
    revokeFamily(familyId: string, now: number): void {
      db.update(apiTokens)
        .set({ revokedAt: now })
        .where(and(eq(apiTokens.familyId, familyId), isNull(apiTokens.revokedAt)))
        .run();
    },
    revokeClientTokens(clientId: string, now: number): void {
      db.update(apiTokens)
        .set({ revokedAt: now })
        .where(and(eq(apiTokens.clientId, clientId), isNull(apiTokens.revokedAt)))
        .run();
    },
    /** Personal tokens of an admin that are still usable, newest first. */
    activePats(adminId: string, now: number): TokenRow[] {
      return db
        .select()
        .from(apiTokens)
        .where(
          and(
            eq(apiTokens.adminId, adminId),
            eq(apiTokens.kind, 'pat'),
            isNull(apiTokens.revokedAt),
            gt(apiTokens.expiresAt, now),
          ),
        )
        .orderBy(desc(apiTokens.createdAt))
        .limit(500)
        .all();
    },
    deleteDeadTokens(before: number): void {
      db.delete(apiTokens)
        .where(or(lt(apiTokens.expiresAt, before), lt(apiTokens.revokedAt, before)))
        .run();
    },

    insertAudit(row: AuditRow): void {
      db.insert(mcpAudit).values(row).run();
    },
    auditPage(cursor: string | undefined, limit: number): Page<AuditEntry> {
      const rows = db
        .select()
        .from(mcpAudit)
        .where(keysetBefore(mcpAudit.ts, mcpAudit.id, decodeCursor(cursor)))
        .orderBy(desc(mcpAudit.ts), desc(mcpAudit.id))
        .limit(limit + 1)
        .all();
      const page = toPage(rows, limit, (r) => [r.ts, r.id]);
      return {
        items: page.items.map((r) => ({
          id: r.id,
          ts: r.ts,
          actor: r.actor,
          tool: r.tool,
          projectId: r.projectId,
          args: r.args,
          result: r.result,
          durationMs: r.durationMs,
        })),
        nextCursor: page.nextCursor,
      };
    },
    deleteAuditBefore(before: number): void {
      db.delete(mcpAudit).where(lt(mcpAudit.ts, before)).run();
    },
  };
});
