import {
  DEFAULT_PAGE_SIZE,
  type Page,
  type SessionSummary,
  type UserDetail,
  type UserSummary,
} from '@app/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '../../shared/api/client.ts';
import { windowFor, type Range } from '../../shared/state/scope.ts';

export function useUsers(projectId: string, range: Range) {
  return useInfiniteQuery({
    queryKey: ['users', projectId, range],
    queryFn: ({ pageParam, signal }) => {
      const { from, to } = windowFor(range);
      const params = new URLSearchParams({
        projectId,
        from: String(from),
        to: String(to),
        limit: String(DEFAULT_PAGE_SIZE),
      });
      if (pageParam) params.set('cursor', pageParam);
      return api<Page<UserSummary>>('GET', `/api/users?${params}`, undefined, signal);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useUser(id: string) {
  return useQuery({
    queryKey: ['user', id],
    queryFn: ({ signal }) =>
      api<UserDetail>('GET', `/api/users/${encodeURIComponent(id)}`, undefined, signal),
    retry: (count, error) => (error as { status?: number }).status !== 404 && count < 2,
  });
}

export function useUserSessions(id: string) {
  return useInfiniteQuery({
    queryKey: ['user-sessions', id],
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ limit: String(DEFAULT_PAGE_SIZE) });
      if (pageParam) params.set('cursor', pageParam);
      return api<Page<SessionSummary>>(
        'GET',
        `/api/users/${encodeURIComponent(id)}/sessions?${params}`,
        undefined,
        signal,
      );
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}
