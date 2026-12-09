import {
  DEFAULT_PAGE_SIZE,
  type Page,
  type ReplayManifest,
  type ReplayMark,
  type SessionDetail,
  type SessionFlag,
  type SessionListItem,
  type TimelineItem,
} from '@app/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/api/client.ts';
import { windowFor, type Range } from '../../shared/state/scope.ts';
import type { RecordedEvent } from './replay-model.ts';

export type SessionFilter = 'all' | 'errors' | 'replay';
/** A pattern flag, or empty for any. */
export type FlagFilter = SessionFlag | '';

const enc = encodeURIComponent;
const notFoundNoRetry = (count: number, error: Error) =>
  (error as { status?: number }).status !== 404 && count < 2;

export function useSessions(
  projectId: string,
  range: Range,
  filter: SessionFilter,
  flag: FlagFilter = '',
) {
  return useInfiniteQuery({
    queryKey: ['sessions', projectId, range, filter, flag],
    queryFn: ({ pageParam, signal }) => {
      const { from, to } = windowFor(range);
      const params = new URLSearchParams({
        projectId,
        from: String(from),
        to: String(to),
        limit: String(DEFAULT_PAGE_SIZE),
      });
      if (filter === 'errors') params.set('hasErrors', 'true');
      if (filter === 'replay') params.set('hasReplay', 'true');
      if (flag) params.set('flag', flag);
      if (pageParam) params.set('cursor', pageParam);
      return api<Page<SessionListItem>>('GET', `/api/sessions?${params}`, undefined, signal);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** The newest few sessions, for the overview. */
export function useRecentSessions(projectId: string, range: Range, limit = 5) {
  return useQuery({
    queryKey: ['sessions-recent', projectId, range, limit],
    queryFn: ({ signal }) => {
      const { from, to } = windowFor(range);
      const params = new URLSearchParams({
        projectId,
        from: String(from),
        to: String(to),
        limit: String(limit),
      });
      return api<Page<SessionListItem>>('GET', `/api/sessions?${params}`, undefined, signal);
    },
  });
}

export function useSession(id: string) {
  return useQuery({
    queryKey: ['session', id],
    queryFn: ({ signal }) =>
      api<SessionDetail>('GET', `/api/sessions/${enc(id)}`, undefined, signal),
    retry: notFoundNoRetry,
  });
}

export function useTimeline(id: string) {
  return useQuery({
    queryKey: ['session-timeline', id],
    queryFn: ({ signal }) =>
      api<{ items: TimelineItem[] }>('GET', `/api/sessions/${enc(id)}/timeline`, undefined, signal),
    retry: notFoundNoRetry,
  });
}

export function useMarks(id: string) {
  return useQuery({
    queryKey: ['session-marks', id],
    queryFn: ({ signal }) =>
      api<Page<ReplayMark>>('GET', `/api/sessions/${enc(id)}/marks`, undefined, signal),
  });
}

export function useAddMark(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { offsetMs: number; note: string }) =>
      api<ReplayMark>('POST', `/api/sessions/${enc(id)}/marks`, input),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['session-marks', id] }),
  });
}

export function useRemoveMark(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (markId: string) =>
      api<void>('DELETE', `/api/sessions/${enc(id)}/marks/${enc(markId)}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['session-marks', id] }),
  });
}

export type RecordingState =
  | { status: 'loading'; loaded: number; total: number }
  | { status: 'none' }
  | { status: 'expired' }
  | { status: 'error'; message: string }
  | { status: 'ready'; events: RecordedEvent[]; firstTs: number };

/**
 * Chunks are fetched together (three at a time) and joined. A recording is capped at 10 MB, served gzipped,
 * so loading it whole keeps seeking instant; the player cannot seek into chunks that are not there yet.
 */
export async function loadRecording(
  sessionId: string,
  manifest: ReplayManifest,
  onProgress: (loaded: number, total: number) => void,
  signal: AbortSignal,
): Promise<RecordedEvent[][]> {
  const chunks: RecordedEvent[][] = Array.from({ length: manifest.chunks.length }, () => []);
  let next = 0;
  let loaded = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= manifest.chunks.length) return;
      chunks[i] = await api<RecordedEvent[]>(
        'GET',
        `/api/sessions/${enc(sessionId)}/replay/${manifest.chunks[i]!.seq}`,
        undefined,
        signal,
      );
      loaded += 1;
      onProgress(loaded, manifest.chunks.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return chunks;
}

export function useManifest(id: string, enabled = true) {
  return useQuery({
    enabled: enabled && id !== '',
    queryKey: ['session-replay-manifest', id],
    queryFn: ({ signal }) =>
      api<ReplayManifest>('GET', `/api/sessions/${enc(id)}/replay`, undefined, signal),
    retry: notFoundNoRetry,
  });
}
