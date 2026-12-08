import {
  DEFAULT_PAGE_SIZE,
  type AlertChannels,
  type Issue,
  type IssueDetail,
  type IssueStatus,
  type Occurrence,
  type Page,
} from '@app/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/api/client.ts';
import { windowFor, type Range } from '../../shared/state/scope.ts';

export type StatusFilter = IssueStatus | 'all';

export function useIssues(projectId: string, range: Range, status: StatusFilter) {
  return useInfiniteQuery({
    queryKey: ['issues', projectId, range, status],
    queryFn: ({ pageParam, signal }) => {
      const { from, to } = windowFor(range);
      const params = new URLSearchParams({
        projectId,
        from: String(from),
        to: String(to),
        limit: String(DEFAULT_PAGE_SIZE),
      });
      if (status !== 'all') params.set('status', status);
      if (pageParam) params.set('cursor', pageParam);
      return api<Page<Issue>>('GET', `/api/issues?${params}`, undefined, signal);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useIssue(id: string) {
  return useQuery({
    queryKey: ['issue', id],
    queryFn: ({ signal }) =>
      api<IssueDetail>('GET', `/api/issues/${encodeURIComponent(id)}`, undefined, signal),
    retry: (count, error) => (error as { status?: number }).status !== 404 && count < 2,
  });
}

export function useOccurrences(id: string) {
  return useInfiniteQuery({
    queryKey: ['occurrences', id],
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ limit: String(DEFAULT_PAGE_SIZE) });
      if (pageParam) params.set('cursor', pageParam);
      return api<Page<Occurrence>>(
        'GET',
        `/api/issues/${encodeURIComponent(id)}/occurrences?${params}`,
        undefined,
        signal,
      );
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useSetIssueStatus(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (status: IssueStatus) => api<Issue>('PATCH', `/api/issues/${id}`, { status }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['issue', id] });
      void qc.invalidateQueries({ queryKey: ['issues'] });
    },
  });
}

export function useAlertChannels() {
  return useQuery({
    queryKey: ['alert-channels'],
    queryFn: ({ signal }) => api<AlertChannels>('GET', '/api/alerts/channels', undefined, signal),
    staleTime: 60_000,
  });
}
