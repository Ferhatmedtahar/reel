import type { Page, PageQuery, Tag } from '@app/shared';
import { newId } from '../../common/ids.ts';
import { ConflictException, defineProvider, NotFoundException } from '../../core/index.ts';
import { ProjectsService } from '../projects/projects.service.ts';
import { SessionsService } from '../sessions/sessions.service.ts';
import { TagsRepo, type TagRow } from './tags.repo.ts';

const toDto = (r: TagRow): Tag => ({
  id: r.id,
  projectId: r.projectId,
  name: r.name,
  createdAt: r.createdAt,
});

export const TagsService = defineProvider('TagsService', (inject) => {
  const repo = inject(TagsRepo);
  const projects = inject(ProjectsService);
  const sessions = inject(SessionsService);

  return {
    list(projectId: string, query: PageQuery): Page<Tag> {
      projects.get(projectId);
      const page = repo.page(projectId, query.cursor, query.limit);
      return { items: page.items.map(toDto), nextCursor: page.nextCursor };
    },
    create(projectId: string, name: string): Tag {
      projects.get(projectId);
      if (repo.findByName(projectId, name)) throw new ConflictException('Tag already exists');
      const row: TagRow = { id: newId(), projectId, name, createdAt: Date.now() };
      repo.insert(row);
      return toDto(row);
    },
    remove(projectId: string, id: string): void {
      if (!repo.delete(projectId, id)) throw new NotFoundException('Tag not found');
    },
    listForSession(sessionId: string): Tag[] {
      sessions.requireSession(sessionId);
      return repo.listForSession(sessionId).map(toDto);
    },
    /** A session can only carry tags from its own project. */
    attach(sessionId: string, tagId: string): void {
      const session = sessions.requireSession(sessionId);
      const tag = repo.findById(tagId);
      if (!tag || tag.projectId !== session.projectId) throw new NotFoundException('Tag not found');
      repo.attach(sessionId, tagId);
    },
    detach(sessionId: string, tagId: string): void {
      sessions.requireSession(sessionId);
      repo.detach(sessionId, tagId);
    },
  };
});
