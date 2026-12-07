import { and, desc, eq } from 'drizzle-orm';
import type { Page, PinKind } from '@app/shared';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { decodeCursor, keysetBefore, toPage } from '../../database/keyset.ts';
import { pins } from '../../database/schema.ts';

export type PinRow = typeof pins.$inferSelect;

export const PinsRepo = defineProvider('PinsRepo', (inject) => {
  const { db } = inject(Db);
  return {
    insert(row: typeof pins.$inferInsert): void {
      db.insert(pins).values(row).run();
    },
    findByRef(adminId: string, kind: PinKind, refId: string): PinRow | undefined {
      return db
        .select()
        .from(pins)
        .where(and(eq(pins.adminId, adminId), eq(pins.kind, kind), eq(pins.refId, refId)))
        .get();
    },
    findById(adminId: string, id: string): PinRow | undefined {
      return db
        .select()
        .from(pins)
        .where(and(eq(pins.adminId, adminId), eq(pins.id, id)))
        .get();
    },
    page(
      adminId: string,
      kind: PinKind | undefined,
      cursor: string | undefined,
      limit: number,
    ): Page<PinRow> {
      const rows = db
        .select()
        .from(pins)
        .where(
          and(
            eq(pins.adminId, adminId),
            kind ? eq(pins.kind, kind) : undefined,
            keysetBefore(pins.createdAt, pins.id, decodeCursor(cursor)),
          ),
        )
        .orderBy(desc(pins.createdAt), desc(pins.id))
        .limit(limit + 1)
        .all();
      return toPage(rows, limit, (r) => [r.createdAt, r.id]);
    },
    updateNote(adminId: string, id: string, note: string): void {
      db.update(pins)
        .set({ note })
        .where(and(eq(pins.adminId, adminId), eq(pins.id, id)))
        .run();
    },
    delete(adminId: string, id: string): boolean {
      return (
        db
          .delete(pins)
          .where(and(eq(pins.adminId, adminId), eq(pins.id, id)))
          .run().changes > 0
      );
    },
  };
});
