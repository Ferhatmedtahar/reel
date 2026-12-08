import type { Overview, OverviewPoint, RangeQuery, RoutesQuery, RoutesReport } from '@app/shared';
import { defineProvider } from '../../core/index.ts';
import { ProjectsService } from '../projects/projects.service.ts';
import { AnalyticsRepo } from './analytics.repo.ts';
import { bucketKeys, bucketSizeFor, makeBucketer, QUARTER_HOUR_MS } from './buckets.ts';

export const AnalyticsService = defineProvider('AnalyticsService', (inject) => {
  const repo = inject(AnalyticsRepo);
  const projects = inject(ProjectsService);
  return {
    routes(q: RoutesQuery): RoutesReport {
      projects.get(q.projectId);
      return {
        routes: repo.routeStats(q.projectId, q.from, q.to, q.limit),
        entries: repo.entryExit(q.projectId, q.from, q.to, 'entry', 10),
        exits: repo.entryExit(q.projectId, q.from, q.to, 'exit', 10),
        flow: repo.flow(q.projectId, q.from, q.to, q.limit),
      };
    },
    overview(q: RangeQuery): Overview {
      projects.get(q.projectId); // 404 for an unknown project
      const size = bucketSizeFor(q.from, q.to);
      const label = makeBucketer(q.tz, size);

      const points = new Map<string, OverviewPoint>(
        bucketKeys(q.from, q.to, q.tz, size).map((key) => [
          key,
          { key, sessions: 0, pageviews: 0 },
        ]),
      );
      const add = (rows: { slot: number; n: number }[], field: 'sessions' | 'pageviews') => {
        for (const r of rows) {
          const point = points.get(label(r.slot * QUARTER_HOUR_MS));
          if (point) point[field] += r.n;
        }
      };
      add(repo.sessionSlots(q.projectId, q.from, q.to), 'sessions');
      add(repo.pageviewSlots(q.projectId, q.from, q.to), 'pageviews');

      const totals = repo.sessionTotals(q.projectId, q.from, q.to);
      const counts = repo.eventCounts(q.projectId, q.from, q.to);
      return {
        from: q.from,
        to: q.to,
        bucket: size,
        totals: {
          users: totals.users,
          sessions: totals.sessions,
          avgSessionMs: totals.avgSessionMs,
          pageviews: counts.pageview ?? 0,
          errors: counts.error ?? 0,
          requests: counts.request ?? 0,
        },
        series: [...points.values()],
      };
    },
  };
});
