import { IconRoute } from '@tabler/icons-react';
import type { RouteFlow, RouteStat } from '@app/shared';
import type { ReactNode } from 'react';
import { formatDuration, formatNumber, formatPercent } from '../../shared/format.ts';
import { useScope } from '../../shared/state/scope.ts';
import { Button } from '../../shared/ui/button.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { AnalyticsPage } from '../scope/analytics-page.tsx';
import { useRoutes } from './api.ts';

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="px-4 pb-6">
      <h2 className="text-sm font-medium">{title}</h2>
      {hint ? <p className="mt-0.5 text-xs text-muted">{hint}</p> : null}
      <div className="mt-2 overflow-x-auto rounded-xl border-2 border-line bg-raised shadow-neo">
        {children}
      </div>
    </section>
  );
}

const th = 'px-3 py-2 text-xs font-medium text-muted';
const td = 'px-3 py-2 text-sm tabular-nums';

function RoutesTable({ routes }: { routes: RouteStat[] }) {
  return (
    <table className="w-full min-w-[44rem] text-left">
      <caption className="sr-only">Routes by views</caption>
      <thead>
        <tr>
          <th className={th}>Route</th>
          <th className={`${th} text-right`}>Views</th>
          <th className={`${th} text-right`}>Uniques</th>
          <th className={`${th} text-right`}>Avg time</th>
          <th className={`${th} text-right`}>Avg scroll</th>
          <th className={`${th} text-right`}>Error rate</th>
          <th className={`${th} text-right`}>Rage clicks</th>
        </tr>
      </thead>
      <tbody>
        {routes.map((r) => (
          <tr key={r.route} className="hover:bg-sunken">
            <td className={`${td} max-w-xs truncate font-medium`} title={r.route}>
              {r.route}
            </td>
            <td className={`${td} text-right`}>{formatNumber(r.views)}</td>
            <td className={`${td} text-right`}>{formatNumber(r.uniques)}</td>
            <td className={`${td} text-right`}>
              {r.avgTimeMs === null ? '-' : formatDuration(r.avgTimeMs)}
            </td>
            <td className={`${td} text-right`}>
              {r.avgScrollPct === null ? '-' : `${r.avgScrollPct}%`}
            </td>
            <td className={`${td} text-right ${r.errors > 0 ? 'text-accent-ink' : ''}`}>
              {formatPercent(r.errorRate)}
            </td>
            <td className={`${td} text-right ${r.rageClicks > 0 ? 'text-accent-ink' : ''}`}>
              {formatNumber(r.rageClicks)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function CountTable({ rows, label }: { rows: { route: string; count: number }[]; label: string }) {
  if (rows.length === 0) return <p className="px-3 py-3 text-sm text-muted">Nothing yet</p>;
  return (
    <table className="w-full text-left">
      <caption className="sr-only">{label}</caption>
      <tbody>
        {rows.map((r) => (
          <tr key={r.route} className="hover:bg-sunken">
            <td className={`${td} max-w-xs truncate`} title={r.route}>
              {r.route}
            </td>
            <td className={`${td} text-right text-muted`}>{formatNumber(r.count)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FlowTable({ flow }: { flow: RouteFlow[] }) {
  if (flow.length === 0) {
    return <p className="px-3 py-3 text-sm text-muted">No page-to-page moves in this range.</p>;
  }
  return (
    <table className="w-full min-w-[32rem] text-left">
      <caption className="sr-only">Most common moves between pages</caption>
      <thead>
        <tr>
          <th className={th}>From</th>
          <th className={th}>To</th>
          <th className={`${th} text-right`}>Moves</th>
        </tr>
      </thead>
      <tbody>
        {flow.map((f) => (
          <tr key={`${f.from}>${f.to}`} className="hover:bg-sunken">
            <td className={`${td} max-w-xs truncate`} title={f.from}>
              {f.from}
            </td>
            <td className={`${td} max-w-xs truncate`} title={f.to}>
              {f.to}
            </td>
            <td className={`${td} text-right`}>{formatNumber(f.count)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Body({ projectId }: { projectId: string }) {
  const range = useScope((s) => s.range);
  const q = useRoutes(projectId, range);

  if (q.isPending) {
    return (
      <div
        role="status"
        aria-label="Loading routes"
        aria-busy="true"
        className="flex flex-col gap-3 px-4"
      >
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-10 animate-pulse rounded-lg bg-raised" />
        ))}
      </div>
    );
  }
  if (q.isError) {
    return (
      <StateView
        tone="error"
        title="Could not load routes"
        description={q.error.message}
        action={
          <Button variant="primary" onClick={() => void q.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  const d = q.data;
  if (d.routes.length === 0) {
    return (
      <StateView
        title="No pageviews in this range"
        description="Routes appear once the install snippet runs on your site."
      />
    );
  }
  return (
    <div className="h-full overflow-auto">
      <Section
        title="Top routes"
        hint="Numbers are for the selected range. Ids in URLs are shown as :id."
      >
        <RoutesTable routes={d.routes} />
      </Section>
      <div className="grid gap-x-4 md:grid-cols-2">
        <Section title="Entry pages" hint="Where visits start.">
          <CountTable rows={d.entries} label="Entry pages" />
        </Section>
        <Section title="Exit pages" hint="Where visits end.">
          <CountTable rows={d.exits} label="Exit pages" />
        </Section>
      </div>
      <Section title="Page flow" hint="The most common moves from one page to the next.">
        <FlowTable flow={d.flow} />
      </Section>
    </div>
  );
}

export function RoutesPage() {
  return (
    <AnalyticsPage
      icon={IconRoute}
      title="Routes"
      description="Which pages people use, how long they stay, and where they go next."
    >
      {(project) => <Body projectId={project.id} />}
    </AnalyticsPage>
  );
}
