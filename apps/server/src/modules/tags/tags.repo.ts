import { and, desc, eq } from 'drizzle-orm';
import type { Page } from '@app/shared';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { decodeCursor, keysetBefore, toPage } from '../../database/keyset.ts';
import { sessionTags, tags } from '../../database/schema.ts';

export type TagRow = typeof tags.$inferSelect;

export const TagsRepo = defineProvider('TagsRepo', (inject) => {
  const { db } = inject(Db);
  return {
    insert(row: typeof tags.$inferInsert): void {
      db.insert(tags).values(row).run();
    },
    findById(id: string): TagRow | undefined {
      return db.select().from(tags).where(eq(tags.id, id)).get();
    },
    findByName(projectId: string, name: string): TagRow | undefined {
      return db
        .select()
        .from(tags)
        .where(and(eq(tags.projectId, projectId), eq(tags.name, name)))
        .get();
    },
    page(projectId: string, cursor: string | undefined, limit: number): Page<TagRow> {
      const rows = db
        .select()
        .from(tags)
        .where(
          and(
            eq(tags.projectId, projectId),
            keysetBefore(tags.createdAt, tags.id, decodeCursor(cursor)),
          ),
        )
        .orderBy(desc(tags.createdAt), desc(tags.id))
        .limit(limit + 1)
        .all();
      return toPage(rows, limit, (r) => [r.createdAt, r.id]);
    },
    delete(projectId: string, id: string): boolean {
      return (
        db
          .delete(tags)
          .where(and(eq(tags.projectId, projectId), eq(tags.id, id)))
          .run().changes > 0
      );
    },
    attach(sessionId: string, tagId: string): void {
      db.insert(sessionTags).values({ sessionId, tagId }).onConflictDoNothing().run();
    },
    detach(sessionId: string, tagId: string): void {
      db.delete(sessionTags)
        .where(and(eq(sessionTags.sessionId, sessionId), eq(sessionTags.tagId, tagId)))
        .run();
    },
    listForSession(sessionId: string): TagRow[] {
      return db
        .select({
          id: tags.id,
          projectId: tags.projectId,
          name: tags.name,
          createdAt: tags.createdAt,
        })
        .from(sessionTags)
        .innerJoin(tags, eq(tags.id, sessionTags.tagId))
        .where(eq(sessionTags.sessionId, sessionId))
        .orderBy(tags.name)
        .all();
    },
  };
});
