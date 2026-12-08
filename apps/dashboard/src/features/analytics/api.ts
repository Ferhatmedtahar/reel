import type { Overview, RoutesReport } from '@app/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../../shared/api/client.ts';
import { windowFor, type Range } from '../../shared/state/scope.ts';

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Re-reads every 10 s while the tab is visible, so a fresh visit appears without a reload. */
export function useOverview(projectId: string, range: Range) {
  return useQuery({
    queryKey: ['overview', projectId, range],
    queryFn: ({ signal }) => {
      const { from, to } = windowFor(range);
      const params = new URLSearchParams({
        projectId,
        from: String(from),
        to: String(to),
        tz: timeZone(),
      });
      return api<Overview>('GET', `/api/analytics/overview?${params}`, undefined, signal);
    },
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
  });
}

export function useRoutes(projectId: string, range: Range) {
  return useQuery({
    queryKey: ['routes', projectId, range],
    queryFn: ({ signal }) => {
      const { from, to } = windowFor(range);
      const params = new URLSearchParams({ projectId, from: String(from), to: String(to) });
      return api<RoutesReport>('GET', `/api/analytics/routes?${params}`, undefined, signal);
    },
    placeholderData: keepPreviousData,
  });
}
