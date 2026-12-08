import type { Heatmap, HeatmapKind, ViewportClass } from '@app/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../../shared/api/client.ts';
import { windowFor, type Range } from '../../shared/state/scope.ts';

export function useHeatmap(
  projectId: string,
  range: Range,
  route: string,
  viewport: ViewportClass,
  kind: HeatmapKind,
) {
  return useQuery({
    queryKey: ['heatmap', projectId, range, route, viewport, kind],
    queryFn: ({ signal }) => {
      const { from, to } = windowFor(range);
      const params = new URLSearchParams({
        projectId,
        route,
        viewport,
        kind,
        from: String(from),
        to: String(to),
      });
      return api<Heatmap>('GET', `/api/heatmaps?${params}`, undefined, signal);
    },
    enabled: route !== '',
    placeholderData: keepPreviousData,
  });
}
