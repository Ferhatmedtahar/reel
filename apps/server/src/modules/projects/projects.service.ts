import { createHash, randomBytes } from 'node:crypto';
import { resolveRecordingConfig, recordingConfigSchema, type RecordingConfig } from '@app/shared';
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

const newSecretKey = () => `sk_${randomBytes(24).toString('base64url')}`;

export const ProjectsService = defineProvider('ProjectsService', (inject) => {
  const repo = inject(ProjectsRepo);
  return {
    create(body: CreateProjectBody): CreatedProject {
      const secretKey = newSecretKey();
      const row: ProjectRow = {
        id: newId(),
        name: body.name,
        publicKey: `pk_${randomBytes(18).toString('base64url')}`,
        secretKeyHash: hashSecretKey(secretKey),
        allowedOrigins: body.allowedOrigins ?? [],
        retentionDaysEvents: body.retentionDaysEvents ?? 90,
        retentionDaysReplay: body.retentionDaysReplay ?? 30,
        sampleRate: body.sampleRate ?? 1,
        recordingConfig: null,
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
    /**
     * Used by `/v1/server` to turn an `sk_` key into a project. The lookup is by sha256 of the key, so
     * the comparison happens on a digest and never on the secret itself.
     */
    findBySecretKey(secretKey: string): Project | undefined {
      if (!secretKey.startsWith('sk_')) return undefined;
      const row = repo.findBySecretKeyHash(hashSecretKey(secretKey));
      return row ? toDto(row) : undefined;
    },
    /** Issues a new secret key and invalidates the old one at once. The key is returned only here. */
    rotateSecretKey(id: string): { secretKey: string } {
      this.get(id);
      const secretKey = newSecretKey();
      repo.setSecretKeyHash(id, hashSecretKey(secretKey));
      return { secretKey };
    },
    all(): Project[] {
      return repo.all().map(toDto);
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
    /** The project's recording settings, defaults filled in. Served to browsers by `/v1/config`. */
    recording(id: string): RecordingConfig {
      const row = repo.findById(id);
      if (!row) throw new NotFoundException('Project not found');
      return resolveRecordingConfig(row.recordingConfig);
    },
    /** Has the site started sending? Drives the "waiting for events" badge in the install panel. */
    status(id: string): { lastEventAt: number | null } {
      this.get(id);
      return { lastEventAt: repo.lastEventAt(id) };
    },
    /** Projects that keep their data for their own number of days. The rest follow the server setting. */
    retentionOverrides(): { id: string; eventsDays: number | null; replayDays: number | null }[] {
      return repo
        .all()
        .map((row) => ({ id: row.id, ...resolveRecordingConfig(row.recordingConfig).retention }))
        .filter((p) => p.eventsDays !== null || p.replayDays !== null);
    },
    setRecording(id: string, body: unknown): RecordingConfig {
      this.get(id);
      const config = recordingConfigSchema.parse(body);
      repo.setRecordingConfig(id, config);
      return config;
    },
    remove(id: string): void {
      if (!repo.delete(id)) throw new NotFoundException('Project not found');
    },
  };
});
