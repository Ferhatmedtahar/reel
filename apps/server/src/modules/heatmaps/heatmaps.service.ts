import type { Heatmap, HeatmapQuery } from '@app/shared';
import { defineProvider } from '../../core/index.ts';
import { ProjectsService } from '../projects/projects.service.ts';
import { HeatmapsRepo } from './heatmaps.repo.ts';

const DAY_MS = 86_400_000;
const utcDay = (ts: number) => Math.floor(ts / DAY_MS) * DAY_MS;

export const HeatmapsService = defineProvider('HeatmapsService', (inject) => {
  const repo = inject(HeatmapsRepo);
  const projects = inject(ProjectsService);
  return {
    /**
     * Cells are stored per UTC day, so a range is widened to whole days for them. Scroll depth and the
     * snapshot come from events and use the exact range.
     */
    get(q: HeatmapQuery): Heatmap {
      projects.get(q.projectId);
      const scope = {
        projectId: q.projectId,
        route: q.route,
        viewport: q.viewport,
        from: q.from,
        to: q.to,
      };
      const cells =
        q.kind === 'scroll' ? [] : repo.cells(scope, q.kind, utcDay(q.from), utcDay(q.to - 1));
      const { pages, reached } = repo.scroll(scope);
      return {
        route: q.route,
        viewport: q.viewport,
        kind: q.kind,
        pages,
        cells,
        maxCount: cells.reduce((m, c) => Math.max(m, c.count), 0),
        scroll: reached.map((n, i) => ({ pct: (i + 1) * 10, reached: pages > 0 ? n / pages : 0 })),
        snapshot: repo.snapshot(scope),
      };
    },
  };
});
