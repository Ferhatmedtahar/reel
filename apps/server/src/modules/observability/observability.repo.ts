import { count, sum } from 'drizzle-orm';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { projects, replayChunks } from '../../database/schema.ts';

/** Storage figures for the scrape gauges. Two cheap aggregate reads, cached by the service. */
export const ObservabilityRepo = defineProvider('ObservabilityRepo', (inject) => {
  const { db } = inject(Db);
  return {
    replayBytes(): number {
      const row = db
        .select({ n: sum(replayChunks.bytes) })
        .from(replayChunks)
        .get();
      return Number(row?.n ?? 0);
    },
    projectCount(): number {
      return db.select({ n: count() }).from(projects).get()?.n ?? 0;
    },
  };
});
