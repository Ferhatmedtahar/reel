import type {
  Page,
  PagedRangeQuery,
  PageQuery,
  SessionSummary,
  UserDetail,
  UserSummary,
} from '@app/shared';
import { defineProvider, NotFoundException } from '../../core/index.ts';
import { ProjectsService } from '../projects/projects.service.ts';
import { UsersRepo } from './users.repo.ts';

export const UsersService = defineProvider('UsersService', (inject) => {
  const repo = inject(UsersRepo);
  const projects = inject(ProjectsService);
  return {
    list(q: PagedRangeQuery): Page<UserSummary> {
      projects.get(q.projectId); // 404 for an unknown project
      return repo.page(q.projectId, q.from, q.to, q.cursor, q.limit);
    },
    get(id: string): UserDetail {
      const user = repo.detail(id);
      if (!user) throw new NotFoundException('User not found');
      return user;
    },
    sessions(id: string, q: PageQuery): Page<SessionSummary> {
      const page = repo.sessionsPage(id, q.cursor, q.limit);
      if (!page) throw new NotFoundException('User not found');
      return page;
    },
  };
});
