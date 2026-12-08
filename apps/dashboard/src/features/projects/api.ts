import {
  DEFAULT_PAGE_SIZE,
  type CreatedProject,
  type CreateProjectBody,
  type Page,
  type Project,
} from '@app/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/api/client.ts';

const KEY = ['projects'] as const;

export function useProjects() {
  return useInfiniteQuery({
    queryKey: KEY,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ limit: String(DEFAULT_PAGE_SIZE) });
      if (pageParam) params.set('cursor', pageParam);
      return api<Page<Project>>('GET', `/api/projects?${params}`, undefined, signal);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateProjectBody) => api<CreatedProject>('POST', '/api/projects', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

/** Issues a new secret key. The old one stops working at once; the new one is shown only in the response. */
export function useRotateSecretKey(projectId: string) {
  return useMutation({
    mutationFn: () =>
      api<{ secretKey: string }>(
        'POST',
        `/api/projects/${encodeURIComponent(projectId)}/secret-key`,
      ),
  });
}
