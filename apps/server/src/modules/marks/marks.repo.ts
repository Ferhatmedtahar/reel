import { asc, count, eq } from 'drizzle-orm';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { replayMarks } from '../../database/schema.ts';

export type MarkRow = typeof replayMarks.$inferSelect;

/** A replay is at most a day long and marks are hand-written, so one session never has many. */
export const MAX_MARKS_PER_SESSION = 500;

export const MarksRepo = defineProvider('MarksRepo', (inject) => {
  const { db } = inject(Db);
  return {
    insert(row: typeof replayMarks.$inferInsert): void {
      db.insert(replayMarks).values(row).run();
    },
    findById(id: string): MarkRow | undefined {
      return db.select().from(replayMarks).where(eq(replayMarks.id, id)).get();
    },
    listForSession(sessionId: string): MarkRow[] {
      return db
        .select()
        .from(replayMarks)
        .where(eq(replayMarks.sessionId, sessionId))
        .orderBy(asc(replayMarks.offsetMs), asc(replayMarks.id))
        .limit(MAX_MARKS_PER_SESSION)
        .all();
    },
    countForSession(sessionId: string): number {
      return (
        db
          .select({ n: count() })
          .from(replayMarks)
          .where(eq(replayMarks.sessionId, sessionId))
          .get()?.n ?? 0
      );
    },
    updateNote(id: string, note: string): void {
      db.update(replayMarks).set({ note }).where(eq(replayMarks.id, id)).run();
    },
    delete(id: string): boolean {
      return db.delete(replayMarks).where(eq(replayMarks.id, id)).run().changes > 0;
    },
  };
});
