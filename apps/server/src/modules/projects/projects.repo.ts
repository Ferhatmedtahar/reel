import { desc, eq, max } from 'drizzle-orm';
import type { Page } from '@app/shared';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { decodeCursor, keysetBefore, toPage } from '../../database/keyset.ts';
import { events, projects } from '../../database/schema.ts';

export type ProjectRow = typeof projects.$inferSelect;
export type ProjectPatch = Partial<
  Pick<
    ProjectRow,
    'name' | 'allowedOrigins' | 'retentionDaysEvents' | 'retentionDaysReplay' | 'sampleRate'
  >
>;

export const ProjectsRepo = defineProvider('ProjectsRepo', (inject) => {
  const { db } = inject(Db);
  return {
    insert(row: typeof projects.$inferInsert): void {
      db.insert(projects).values(row).run();
    },
    findById(id: string): ProjectRow | undefined {
      return db.select().from(projects).where(eq(projects.id, id)).get();
    },
    /** Every project, oldest first. Projects are few; capped as a safety net. */
    all(): ProjectRow[] {
      return db.select().from(projects).orderBy(projects.createdAt).limit(1000).all();
    },
    findByPublicKey(publicKey: string): ProjectRow | undefined {
      return db.select().from(projects).where(eq(projects.publicKey, publicKey)).get();
    },
    findBySecretKeyHash(hash: string): ProjectRow | undefined {
      return db.select().from(projects).where(eq(projects.secretKeyHash, hash)).get();
    },
    /** When the project's newest event happened, or null when nothing has arrived yet. */
    lastEventAt(id: string): number | null {
      return (
        db
          .select({ ts: max(events.ts) })
          .from(events)
          .where(eq(events.projectId, id))
          .get()?.ts ?? null
      );
    },
    setRecordingConfig(id: string, config: unknown): void {
      db.update(projects).set({ recordingConfig: config }).where(eq(projects.id, id)).run();
    },
    setSecretKeyHash(id: string, hash: string): void {
      db.update(projects).set({ secretKeyHash: hash }).where(eq(projects.id, id)).run();
    },
    page(cursor: string | undefined, limit: number): Page<ProjectRow> {
      const rows = db
        .select()
        .from(projects)
        .where(keysetBefore(projects.createdAt, projects.id, decodeCursor(cursor)))
        .orderBy(desc(projects.createdAt), desc(projects.id))
        .limit(limit + 1)
        .all();
      return toPage(rows, limit, (r) => [r.createdAt, r.id]);
    },
    update(id: string, patch: ProjectPatch): void {
      db.update(projects).set(patch).where(eq(projects.id, id)).run();
    },
    /** Foreign keys cascade: the project's visitors, sessions, events and tags go with it. */
    delete(id: string): boolean {
      return db.delete(projects).where(eq(projects.id, id)).run().changes > 0;
    },
  };
});
