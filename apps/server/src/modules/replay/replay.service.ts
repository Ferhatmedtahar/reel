import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import type { Project, ReplayChunkBody, ReplayManifest } from '@app/shared';
import { Config } from '../../config/config.ts';
import {
  BadRequestException,
  defineProvider,
  NotFoundException,
  PayloadTooLargeException,
} from '../../core/index.ts';
import { ReplayRepo } from './replay.repo.ts';
import { ReplayStorage, replayKey } from './replay-storage.ts';

const DAY_MS = 86_400_000;
/** rrweb event types: 2 = full snapshot. */
const FULL_SNAPSHOT = 2;

export const ReplayService = defineProvider('ReplayService', (inject) => {
  const repo = inject(ReplayRepo);
  const storage = inject(ReplayStorage);
  const config = inject(Config);
  return {
    /**
     * Stores one chunk of a recording. The session must already exist (the SDK sends events first), and
     * belongs to this project because the id is namespaced by it. Returns false when the chunk was a retry.
     */
    record(project: Project, body: ReplayChunkBody, now: number = Date.now()): boolean {
      const sessionId = `${project.id}:${body.session_id}`;
      if (!repo.sessionExists(sessionId)) throw new NotFoundException('Unknown session');
      if (repo.find(sessionId, body.seq)) return false;
      if (repo.bytesOf(sessionId) >= config.REPLAY_MAX_BYTES_PER_SESSION) {
        throw new PayloadTooLargeException('Recording size limit reached for this session');
      }

      const skew = now - body.sent_at;
      let first = Infinity;
      let last = -Infinity;
      for (const e of body.events) {
        first = Math.min(first, e.timestamp);
        last = Math.max(last, e.timestamp);
      }
      if (!Number.isFinite(first)) throw new BadRequestException('Chunk has no events');
      const firstTs = Math.min(first + skew, now);
      const lastTs = Math.min(last + skew, now);

      const gz = gzipSync(JSON.stringify(body.events));
      const day = new Date(firstTs).toISOString().slice(0, 10);
      const hash = createHash('sha1').update(sessionId).digest('hex').slice(0, 20);
      const key = replayKey(project.id, day, hash, body.seq);
      storage.put(key, gz);
      const inserted = repo.insert({
        sessionId,
        seq: body.seq,
        projectId: project.id,
        firstTs,
        lastTs,
        eventCount: body.events.length,
        hasSnapshot: body.events.some((e) => e.type === FULL_SNAPSHOT),
        bytes: gz.byteLength,
        storageKey: key,
        createdAt: now,
      });
      if (!inserted) storage.delete(key); // lost a race with an identical retry
      return inserted;
    },

    manifest(sessionId: string): ReplayManifest {
      if (!repo.sessionExists(sessionId)) throw new NotFoundException('Session not found');
      const chunks = repo.list(sessionId);
      return {
        sessionId,
        available: chunks.length > 0,
        firstTs: chunks[0]?.firstTs ?? null,
        chunks,
      };
    },

    /** The gzip bytes of one chunk, served as they are stored. */
    chunk(sessionId: string, seq: number): Uint8Array {
      const row = repo.find(sessionId, seq);
      const bytes = row ? storage.get(row.storageKey) : undefined;
      if (!bytes) throw new NotFoundException('Recording not found or expired');
      return bytes;
    },
  };
});

export { DAY_MS };
