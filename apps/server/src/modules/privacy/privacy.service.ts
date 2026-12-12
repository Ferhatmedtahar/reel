import { createHmac, randomUUID } from 'node:crypto';
import type { EraseResult, ErasePersonQuery, RetentionResult } from '@app/shared';
import { Config } from '../../config/config.ts';
import { SettingsService } from '../settings/settings.service.ts';
import { defineProvider, NotFoundException } from '../../core/index.ts';
import { LoggerProvider } from '../../common/logger.ts';
import { AuthService } from '../auth/auth.service.ts';
import { OAuthService } from '../oauth/oauth.service.ts';
import { ReplayStorage } from '../replay/replay-storage.ts';
import { ProjectsService } from '../projects/projects.service.ts';
import { PrivacyRepo, SLICE, type ReplayRowRef, type RetentionScope } from './privacy.repo.ts';

const DAY = 86_400_000;

const emptyErase = (): EraseResult => ({
  visitors: 0,
  sessions: 0,
  events: 0,
  requests: 0,
  logs: 0,
  errorOccurrences: 0,
  replayChunks: 0,
  replayFiles: 0,
  pins: 0,
});

/** Lets the event loop serve other requests between slices of a long job. */
const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

export const PrivacyService = defineProvider('PrivacyService', (inject) => {
  const config = inject(Config);
  const settings = inject(SettingsService);
  const repo = inject(PrivacyRepo);
  const projects = inject(ProjectsService);
  const storage = inject(ReplayStorage);
  const auth = inject(AuthService);
  const oauth = inject(OAuthService);
  const logger = inject(LoggerProvider);

  /** A short, keyed hash of an id: lets an admin match audit rows without storing the id. */
  const subjectHash = (kind: 'user' | 'anon', id: string): string =>
    createHmac('sha256', config.SESSION_SECRET).update(`${kind}:${id}`).digest('hex').slice(0, 16);

  const audit = (row: {
    kind: 'erase' | 'retention' | 'ai_tokens_revoked';
    actor: string;
    projectId: string | null;
    subject: string | null;
    counts: Record<string, number>;
    now: number;
  }) => {
    repo.insertAudit({
      id: randomUUID(),
      ts: row.now,
      kind: row.kind,
      actor: row.actor,
      projectId: row.projectId,
      subject: row.subject,
      counts: row.counts,
    });
  };

  /** Deletes recording files. Rows are already gone; a file that cannot be removed is logged, not hidden. */
  const removeFiles = (refs: ReplayRowRef[]): number => {
    let removed = 0;
    for (const r of refs) {
      try {
        storage.delete(r.storageKey);
        removed++;
      } catch (err) {
        logger.error({ err, storageKey: r.storageKey }, 'could not delete a replay file');
      }
    }
    return removed;
  };

  // A password change at boot (ADMIN_PASSWORD differs from the stored one) also ends every AI credential.
  // Auth cannot do this itself: it would have to depend on the OAuth module.
  if (auth.passwordChangedAtBoot) {
    const now = Date.now();
    const revoked = repo.revokeAllAiTokens(now);
    audit({
      kind: 'ai_tokens_revoked',
      actor: 'system',
      projectId: null,
      subject: null,
      counts: { tokens: revoked },
      now,
    });
    logger.info({ revoked }, 'admin password changed: AI tokens revoked');
  }

  /** One slice-by-slice retention pass over a scope. Adds what it deleted to `result`. */
  async function sweep(
    scope: RetentionScope,
    replayCutoff: number,
    eventsCutoff: number,
    result: RetentionResult,
  ): Promise<void> {
    for (;;) {
      const refs = repo.replayOlderThan(replayCutoff, SLICE, scope);
      if (refs.length === 0) break;
      repo.deleteReplayRows(refs);
      result.replayChunks += refs.length;
      result.replayFiles += removeFiles(refs);
      if (refs.length < SLICE) break;
      await tick();
    }

    for (const table of ['events', 'requests', 'logs', 'error_occurrences'] as const) {
      const key = table === 'error_occurrences' ? 'errorOccurrences' : table;
      for (;;) {
        const n = repo.sweepOlderThan(table, eventsCutoff, SLICE, scope);
        result[key] += n;
        if (n < SLICE) break;
        await tick();
      }
    }

    for (;;) {
      const ids = repo.sessionsStartedBefore(eventsCutoff, SLICE, scope);
      if (ids.length === 0) break;
      const refs = repo.replayRefsOfSessions(ids);
      repo.deleteSessions(ids);
      result.sessions += ids.length;
      result.replayChunks += refs.length;
      result.replayFiles += removeFiles(refs);
      if (ids.length < SLICE) break;
      await tick();
    }

    for (;;) {
      const n = repo.deleteOrphanVisitors(eventsCutoff, SLICE, scope);
      result.visitors += n;
      if (n < SLICE) break;
      await tick();
    }
    for (;;) {
      const n = repo.deleteOrphanIssues(eventsCutoff, SLICE, scope);
      result.issues += n;
      if (n < SLICE) break;
      await tick();
    }
  }

  return {
    /**
     * Erases one person from one project: every visitor row with that user id (or the one anonymous visitor),
     * their sessions and everything under them, and their recording files. Writes one audit row (counts and
     * a hash, never the id).
     */
    erasePerson(query: ErasePersonQuery, actor: string, now: number = Date.now()): EraseResult {
      if (!repo.projectExists(query.projectId)) throw new NotFoundException('Project not found');
      const who = query.userId ? { userId: query.userId } : { anonId: query.anonId ?? '' };
      const visitorIds = repo.visitorIdsOf(query.projectId, who);
      const sessionIds = repo.sessionIdsOfVisitors(visitorIds);
      const result = emptyErase();
      if (visitorIds.length > 0) {
        // Backend rows have no session of their own; they belong to the person through the trace ids of the
        // person's browser requests. Collect everything before the delete, because the cascade removes the
        // browser requests that hold those trace ids.
        const traceIds = repo.traceIdsOfSessions(sessionIds);
        Object.assign(result, repo.countPerson(visitorIds, sessionIds));
        const backend = repo.countBackend(query.projectId, traceIds);
        result.requests += backend.requests;
        result.logs += backend.logs;
        result.errorOccurrences += backend.errorOccurrences;
        const refs = repo.replayRefsOfSessions(sessionIds);
        result.pins = repo.deletePerson({
          projectId: query.projectId,
          visitorIds,
          sessionIds,
          traceIds,
          rawId: query.userId ?? query.anonId ?? '',
        });
        result.replayFiles = removeFiles(refs);
      }
      audit({
        kind: 'erase',
        actor,
        projectId: query.projectId,
        subject: query.userId
          ? subjectHash('user', query.userId)
          : subjectHash('anon', query.anonId ?? ''),
        counts: { ...result },
        now,
      });
      return result;
    },

    /**
     * One retention pass. Each step works in slices of SLICE rows so a big project never holds a long lock.
     * Order matters: recordings first (files need their rows), then the swept tables, then whole old sessions
     * (their leftover rows cascade), then visitors and issues left with nothing.
     */
    async runRetention(now: number = Date.now()): Promise<RetentionResult> {
      const result: RetentionResult = {
        events: 0,
        requests: 0,
        logs: 0,
        errorOccurrences: 0,
        sessions: 0,
        visitors: 0,
        issues: 0,
        replayChunks: 0,
        replayFiles: 0,
      };
      const globalReplayDays = settings.number('retentionDaysReplay');
      const globalEventsDays = settings.number('retentionDaysEvents');

      // A project with its own limits gets its own pass. Everyone else shares one pass with the server setting.
      const overrides = projects.retentionOverrides();
      for (const p of overrides) {
        await sweep(
          { project: p.id },
          now - (p.replayDays ?? globalReplayDays) * DAY,
          now - (p.eventsDays ?? globalEventsDays) * DAY,
          result,
        );
      }
      await sweep(
        { except: overrides.map((p) => p.id) },
        now - globalReplayDays * DAY,
        now - globalEventsDays * DAY,
        result,
      );

      // Expired OAuth codes, dead tokens and old MCP audit rows (their own retention rules).
      oauth.housekeeping(now);
      repo.optimize();
      audit({
        kind: 'retention',
        actor: 'system',
        projectId: null,
        subject: null,
        counts: { ...result },
        now,
      });
      return result;
    },

    listAudit(limit = 100) {
      return { items: repo.listAudit(limit), nextCursor: null };
    },
  };
});
