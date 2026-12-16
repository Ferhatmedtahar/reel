import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { Project, ReplayChunkBody, ReplayManifest, TimelineItem } from '@app/shared';
import { Config } from '../../config/config.ts';
import {
  BadRequestException,
  defineProvider,
  NotFoundException,
  PayloadTooLargeException,
} from '../../core/index.ts';
import { ReplayRepo, type ChunkRow } from './replay.repo.ts';
import { ReplayStorage, replayKey } from './replay-storage.ts';
import {
  createStoryReader,
  formatOffset,
  mergeStory,
  pageOutline,
  type PageOutline,
  type Story,
  type StoryLine,
} from './replay-text.ts';

const DAY_MS = 86_400_000;
/** rrweb event types: 2 = full snapshot. */
const FULL_SNAPSHOT = 2;
/**
 * Rebuilding a recording as text is CPU work on the same thread as ingest, so each call stops after this much
 * time (checked between chunks) and says how far it got.
 */
export const TEXT_BUDGET_MS = 1500;
/** Stories kept in memory, so an agent asking twice costs nothing. */
const STORY_CACHE = 20;
/** Ingest refuses chunks that inflate past 20 MB; this guards reading one back. */
const MAX_INFLATED = 32 * 1024 * 1024;

export interface SessionStory extends Story {
  /** False when the session has no recording: the lines then come from the timeline only. */
  recorded: boolean;
  startTs: number | null;
  notes: string[];
}

export interface PageText extends PageOutline {
  ts: number;
  notes: string[];
}

interface CachedStory {
  key: string;
  lines: StoryLine[];
  notes: string[];
}

export const ReplayService = defineProvider('ReplayService', (inject) => {
  const repo = inject(ReplayRepo);
  const storage = inject(ReplayStorage);
  const config = inject(Config);
  const stories = new Map<string, CachedStory>();

  /** One chunk's events, or null when its file is gone or unreadable. */
  const load = (row: ChunkRow): unknown[] | null => {
    const bytes = storage.get(row.storageKey);
    if (!bytes) return null;
    try {
      const events: unknown = JSON.parse(
        gunzipSync(bytes, { maxOutputLength: MAX_INFLATED }).toString('utf8'),
      );
      return Array.isArray(events) ? events : null;
    } catch {
      return null;
    }
  };

  const rowsOf = (sessionId: string) => {
    if (!repo.sessionExists(sessionId)) throw new NotFoundException('Session not found');
    return repo.rows(sessionId);
  };

  function readStory(rows: ChunkRow[], clock: () => number): CachedStory {
    const reader = createStoryReader();
    const notes: string[] = [];
    const started = clock();
    let missing = 0;
    for (const row of rows) {
      if (clock() - started > TEXT_BUDGET_MS) {
        notes.push(
          `Stopped reading the recording at ${formatOffset(row.firstTs - rows[0]!.firstTs)} (time limit); ` +
            'later lines come from events only.',
        );
        break;
      }
      const events = load(row);
      if (!events) {
        missing += 1;
        continue;
      }
      reader.read({ firstTs: row.firstTs, events });
    }
    if (missing)
      notes.push(`${missing} recording chunk(s) could not be read (expired or damaged).`);
    if (reader.mirror.truncated)
      notes.push('The page was too large to mirror fully; some text may be missing.');
    return { key: `${rows.length}:${rows.at(-1)?.seq ?? -1}`, lines: reader.lines, notes };
  }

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

    /**
     * What the user saw and did, as text: the recording read through a text mirror, merged with the session's
     * `timeline` (errors, requests, console, backend). Without a recording, the timeline alone, with a note.
     */
    story(
      sessionId: string,
      timeline: TimelineItem[],
      clock: () => number = Date.now,
    ): SessionStory {
      const rows = rowsOf(sessionId);
      const key = `${rows.length}:${rows.at(-1)?.seq ?? -1}`;
      let cached = stories.get(sessionId);
      if (!cached || cached.key !== key) {
        cached = readStory(rows, clock);
        stories.delete(sessionId);
        stories.set(sessionId, cached);
        if (stories.size > STORY_CACHE) stories.delete(stories.keys().next().value!);
      }
      const startTs = rows.length
        ? Math.min(...rows.map((r) => r.firstTs))
        : (timeline[0]?.ts ?? null);
      const notes = [...cached.notes];
      if (!rows.length)
        notes.push(
          'This session has no recording (not sampled, or removed by retention): lines come from events only.',
        );
      const merged = mergeStory(cached.lines, timeline, startTs ?? 0);
      if (merged.cut)
        notes.push('The story was cut: ask about a shorter part with get_page_text_at.');
      return { recorded: rows.length > 0, startTs, ...merged, notes };
    },

    /** The page as text at server time `ts`, rebuilt from the last full snapshot before it. */
    pageTextAt(sessionId: string, ts: number, clock: () => number = Date.now): PageText {
      const rows = rowsOf(sessionId);
      if (!rows.length)
        throw new NotFoundException(
          'This session has no recording (not sampled, or removed by retention)',
        );
      let start = -1;
      for (let i = 0; i < rows.length; i++)
        if (rows[i]!.hasSnapshot && rows[i]!.firstTs <= ts) start = i;
      if (start < 0) start = rows.findIndex((r) => r.hasSnapshot);
      if (start < 0)
        throw new NotFoundException('The recording has no full snapshot to start from');

      const reader = createStoryReader();
      const notes: string[] = [];
      const started = clock();
      for (let i = start; i < rows.length; i++) {
        const row = rows[i]!;
        if (i > start && row.firstTs > ts) break;
        if (clock() - started > TEXT_BUDGET_MS) {
          notes.push(
            'Stopped early (time limit): the page may be from slightly before that moment.',
          );
          break;
        }
        const events = load(row);
        if (!events) {
          notes.push(`Recording chunk ${row.seq} could not be read (expired or damaged).`);
          continue;
        }
        reader.read({ firstTs: row.firstTs, events }, ts);
      }
      if (ts < rows[start]!.firstTs)
        notes.push('That moment is before the recording started; showing its start.');
      const outline = pageOutline(reader.mirror, { href: reader.href, viewport: reader.viewport });
      if (outline.cut) notes.push('The page text was cut at 20 kB.');
      return { ts, ...outline, notes };
    },
  };
});

export { DAY_MS };
