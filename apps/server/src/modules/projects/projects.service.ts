import { createHash, randomBytes } from 'node:crypto';
import type {
  CreatedProject,
  CreateProjectBody,
  Page,
  PageQuery,
  Project,
  UpdateProjectBody,
} from '@app/shared';
import { newId } from '../../common/ids.ts';
import { defineProvider, NotFoundException } from '../../core/index.ts';
import { ProjectsRepo, type ProjectRow } from './projects.repo.ts';

const toDto = (r: ProjectRow): Project => ({
  id: r.id,
  name: r.name,
  publicKey: r.publicKey,
  allowedOrigins: r.allowedOrigins,
  retentionDaysEvents: r.retentionDaysEvents,
  retentionDaysReplay: r.retentionDaysReplay,
  sampleRate: r.sampleRate,
  createdAt: r.createdAt,
});

/** Secret keys are only ever compared by hash, so ingest can verify them without storing them. */
export const hashSecretKey = (secret: string) => createHash('sha256').update(secret).digest('hex');

export const ProjectsService = defineProvider('ProjectsService', (inject) => {
  const repo = inject(ProjectsRepo);
  return {
    create(body: CreateProjectBody): CreatedProject {
      const secretKey = `sk_${randomBytes(24).toString('base64url')}`;
      const row: ProjectRow = {
        id: newId(),
        name: body.name,
        publicKey: `pk_${randomBytes(18).toString('base64url')}`,
        secretKeyHash: hashSecretKey(secretKey),
        allowedOrigins: body.allowedOrigins ?? [],
        retentionDaysEvents: body.retentionDaysEvents ?? 90,
        retentionDaysReplay: body.retentionDaysReplay ?? 30,
        sampleRate: body.sampleRate ?? 1,
        createdAt: Date.now(),
      };
      repo.insert(row);
      return { ...toDto(row), secretKey };
    },
    /** Used by ingest to turn a `pk_` key into a project. Returns undefined for an unknown key. */
    findByPublicKey(publicKey: string): Project | undefined {
      const row = repo.findByPublicKey(publicKey);
      return row ? toDto(row) : undefined;
    },
    list(query: PageQuery): Page<Project> {
      const page = repo.page(query.cursor, query.limit);
      return { items: page.items.map(toDto), nextCursor: page.nextCursor };
    },
    get(id: string): Project {
      const row = repo.findById(id);
      if (!row) throw new NotFoundException('Project not found');
      return toDto(row);
    },
    update(id: string, body: UpdateProjectBody): Project {
      this.get(id);
      repo.update(id, body);
      return this.get(id);
    },
    remove(id: string): void {
      if (!repo.delete(id)) throw new NotFoundException('Project not found');
    },
  };
});
