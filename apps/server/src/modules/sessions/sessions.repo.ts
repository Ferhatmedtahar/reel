import { eq } from 'drizzle-orm';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { sessions } from '../../database/schema.ts';

export const SessionsRepo = defineProvider('SessionsRepo', (inject) => {
  const { db } = inject(Db);
  return {
    findBasic(id: string): { id: string; projectId: string } | undefined {
      return db
        .select({ id: sessions.id, projectId: sessions.projectId })
        .from(sessions)
        .where(eq(sessions.id, id))
        .get();
    },
  };
});
