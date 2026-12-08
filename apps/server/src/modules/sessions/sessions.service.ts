import type {
  Page,
  SessionDetail,
  SessionListItem,
  SessionListQuery,
  TimelineItem,
} from '@app/shared';
import { defineProvider, NotFoundException } from '../../core/index.ts';
import { SessionsRepo } from './sessions.repo.ts';

export const SessionsService = defineProvider('SessionsService', (inject) => {
  const repo = inject(SessionsRepo);
  return {
    requireSession(id: string): { id: string; projectId: string } {
      const session = repo.findBasic(id);
      if (!session) throw new NotFoundException('Session not found');
      return session;
    },
    list(q: SessionListQuery): Page<SessionListItem> {
      return repo.page(q);
    },
    get(id: string): SessionDetail {
      const s = repo.detail(id);
      if (!s) throw new NotFoundException('Session not found');
      return s;
    },
    timeline(id: string): { items: TimelineItem[] } {
      this.requireSession(id);
      return { items: repo.timeline(id) };
    },
  };
});
