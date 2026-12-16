import type { ReplayChunkInfo } from '@app/shared';
import { asc, eq, sql } from 'drizzle-orm';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { replayChunks, sessions } from '../../database/schema.ts';

export interface ChunkRow {
  sessionId: string;
  seq: number;
  projectId: string;
  firstTs: number;
  lastTs: number;
  eventCount: number;
  hasSnapshot: boolean;
  bytes: number;
  storageKey: string;
  createdAt: number;
}

export const ReplayRepo = defineProvider('ReplayRepo', (inject) => {
  const { db } = inject(Db);
  return {
    sessionProject(sessionId: string): string | undefined {
      return db
        .select({ projectId: sessions.projectId })
        .from(sessions)
        .where(eq(sessions.id, sessionId))
        .get()?.projectId;
    },
    bytesOf(sessionId: string): number {
      return (
        db
          .select({ bytes: sessions.replayBytes })
          .from(sessions)
          .where(eq(sessions.id, sessionId))
          .get()?.bytes ?? 0
      );
    },
    find(sessionId: string, seq: number): ChunkRow | undefined {
      return db
        .select()
        .from(replayChunks)
        .where(sql`${replayChunks.sessionId} = ${sessionId} and ${replayChunks.seq} = ${seq}`)
        .get();
    },
    /**
     * Records a chunk and grows the session totals in one transaction. Idempotent by (session, seq):
     * a retried chunk inserts nothing and returns false.
     */
    insert(row: ChunkRow): boolean {
      return db.transaction((tx) => {
        const added = tx.insert(replayChunks).values(row).onConflictDoNothing().run().changes;
        if (!added) return false;
        tx.update(sessions)
          .set({
            replayBytes: sql`${sessions.replayBytes} + ${row.bytes}`,
            replayFirstTs: sql`min(coalesce(${sessions.replayFirstTs}, ${row.firstTs}), ${row.firstTs})`,
          })
          .where(eq(sessions.id, row.sessionId))
          .run();
        return true;
      });
    },
    list(sessionId: string): ReplayChunkInfo[] {
      return db
        .select({
          seq: replayChunks.seq,
          firstTs: replayChunks.firstTs,
          lastTs: replayChunks.lastTs,
          eventCount: replayChunks.eventCount,
          hasSnapshot: replayChunks.hasSnapshot,
          bytes: replayChunks.bytes,
        })
        .from(replayChunks)
        .where(eq(replayChunks.sessionId, sessionId))
        .orderBy(asc(replayChunks.seq))
        .all();
    },
    /** Every chunk row of a session, with its storage key, in recording order. */
    rows(sessionId: string): ChunkRow[] {
      return db
        .select()
        .from(replayChunks)
        .where(eq(replayChunks.sessionId, sessionId))
        .orderBy(asc(replayChunks.seq))
        .all();
    },
    sessionExists(sessionId: string): boolean {
      return !!db
        .select({ id: sessions.id })
        .from(sessions)
        .where(eq(sessions.id, sessionId))
        .get();
    },
  };
});
