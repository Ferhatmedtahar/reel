import { eq } from 'drizzle-orm';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { preferences } from '../../database/schema.ts';

export const PreferencesRepo = defineProvider('PreferencesRepo', (inject) => {
  const { db } = inject(Db);
  return {
    listForAdmin(adminId: string): Array<{ key: string; value: unknown }> {
      return db
        .select({ key: preferences.key, value: preferences.value })
        .from(preferences)
        .where(eq(preferences.adminId, adminId))
        .all();
    },
    upsert(adminId: string, key: string, value: unknown, now: number): void {
      db.insert(preferences)
        .values({ adminId, key, value, updatedAt: now })
        .onConflictDoUpdate({
          target: [preferences.adminId, preferences.key],
          set: { value, updatedAt: now },
        })
        .run();
    },
  };
});
