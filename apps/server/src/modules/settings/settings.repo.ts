import { eq } from 'drizzle-orm';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { settings } from '../../database/schema.ts';

export const SettingsRepo = defineProvider('SettingsRepo', (inject) => {
  const { db } = inject(Db);
  return {
    all(): Array<{ key: string; value: string }> {
      return db.select({ key: settings.key, value: settings.value }).from(settings).all();
    },
    upsert(key: string, value: string, now: number): void {
      db.insert(settings)
        .values({ key, value, updatedAt: now })
        .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: now } })
        .run();
    },
    remove(key: string): void {
      db.delete(settings).where(eq(settings.key, key)).run();
    },
  };
});
