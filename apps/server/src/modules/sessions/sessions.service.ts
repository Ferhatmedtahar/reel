import { defineProvider, NotFoundException } from '../../core/index.ts';
import { SessionsRepo } from './sessions.repo.ts';

/** M1 only needs "does this session exist". The list and detail APIs arrive with M2. */
export const SessionsService = defineProvider('SessionsService', (inject) => {
  const repo = inject(SessionsRepo);
  return {
    requireSession(id: string): { id: string; projectId: string } {
      const session = repo.findBasic(id);
      if (!session) throw new NotFoundException('Session not found');
      return session;
    },
  };
});
