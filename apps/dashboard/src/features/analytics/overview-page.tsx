import {
  IconAlertOctagon,
  IconChartBar,
  IconClock,
  IconEye,
  IconPlayerPlay,
  IconServer,
  IconUsers,
  type Icon,
} from '@tabler/icons-react';
import type { Overview } from '@app/shared';
import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { useState } from 'react';
import { formatDuration, formatNumber } from '../../shared/format.ts';
import { useScope, type Range } from '../../shared/state/scope.ts';
import { BarChart } from '../../shared/ui/bar-chart.tsx';
import { Button } from '../../shared/ui/button.tsx';
import { Stat, StatSkeleton } from '../../shared/ui/stat.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { RecentSessions } from '../sessions/recent-sessions.tsx';
import { onboardingHref } from '../onboarding/onboarding-model.ts';
import { InstallPanel } from '../projects/install-panel.tsx';
import { AnalyticsPage } from '../scope/analytics-page.tsx';
import { useOverview } from './api.ts';

type Metric = 'pageviews' | 'sessions';
const METRICS: { id: Metric; label: string }[] = [
  { id: 'pageviews', label: 'Pageviews' },
  { id: 'sessions', label: 'Sessions' },
];

function Totals({ data }: { data: Overview | null }) {
  const t = data?.totals;
  const cell = (
    label: string,
    icon: Icon,
    value: number | undefined,
    info: string,
    extra?: { alert?: boolean },
  ) =>
    t ? (
      <Stat label={label} icon={icon} info={info} value={formatNumber(value ?? 0)} {...extra} />
    ) : (
      <StatSkeleton />
    );
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {cell(
        'Users',
        IconUsers,
        t?.users,
        'Unique visitors in this range. One person on two devices counts twice unless identified.',
      )}
      {cell(
        'Sessions',
        IconPlayerPlay,
        t?.sessions,
        'Visits. A session ends after 30 minutes without activity.',
      )}
      {cell(
        'Pageviews',
        IconEye,
        t?.pageviews,
        'Pages opened, including route changes in single-page apps.',
      )}
      {cell('Requests', IconServer, t?.requests, "Fetch and XHR calls made by visitors' browsers.")}
      {cell(
        'Errors',
        IconAlertOctagon,
        t?.errors,
        'Errors thrown in the browser or reported by your server.',
        { alert: (t?.errors ?? 0) > 0 },
      )}
      {t ? (
        <Stat
          label="Avg session"
          icon={IconClock}
          info="Average time from the first to the last event of a visit."
          value={formatDuration(t.avgSessionMs)}
        />
      ) : (
        <StatSkeleton />
      )}
    </div>
  );
}

function Chart({ data, range }: { data: Overview; range: Range }) {
  const [metric, setMetric] = useState<Metric>('pageviews');
  const per = data.bucket === 'hour' ? 'hour' : 'day';
  return (
    <div className="rounded-xl border border-line bg-raised p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium">
          {metric === 'pageviews' ? 'Pageviews' : 'Sessions'} per {per}
          <span className="ml-2 text-xs font-normal text-muted">last {range}</span>
        </h2>
        <ToggleGroup
          aria-label="Chart metric"
          value={[metric]}
          onValueChange={(v) => {
            const next = v[0] as Metric | undefined;
            if (next) setMetric(next);
          }}
          className="flex gap-0.5 rounded-lg border border-line bg-sunken/60 p-0.5"
        >
          {METRICS.map((m) => (
            <Toggle
              key={m.id}
              value={m.id}
              className="h-7 rounded-md px-2.5 text-xs font-medium text-muted hover:text-ink data-[pressed]:bg-raised data-[pressed]:text-accent-ink data-[pressed]:shadow-[0_0_0_1px_var(--line-strong)]"
            >
              {m.label}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>
      <BarChart
        label={`${metric} per ${per}`}
        points={data.series.map((p) => ({ key: p.key, value: p[metric] }))}
      />
    </div>
  );
}

export function OverviewPage() {
  const range = useScope((s) => s.range);
  return (
    <AnalyticsPage icon={IconChartBar} title="Overview">
      {(project) => (
        <OverviewBody projectId={project.id} publicKey={project.publicKey} range={range} />
      )}
    </AnalyticsPage>
  );
}

function OverviewBody({
  projectId,
  publicKey,
  range,
}: {
  projectId: string;
  publicKey: string;
  range: Range;
}) {
  const query = useOverview(projectId, range);

  if (query.isError && !query.data) {
    return (
      <StateView
        tone="error"
        title="Could not load the overview"
        description={query.error.message}
        action={
          <Button variant="primary" onClick={() => void query.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }

  const data = query.data ?? null;
  const empty = data !== null && data.totals.sessions === 0 && data.totals.pageviews === 0;

  return (
    <div
      className="h-full overflow-auto px-4 pb-8"
      aria-busy={query.isPending}
      aria-label="Overview"
    >
      <div className="flex flex-col gap-4">
        <Totals data={data} />
        {data === null ? (
          <div
            role="status"
            aria-label="Loading chart"
            className="h-56 animate-pulse rounded-xl bg-raised"
          />
        ) : empty ? (
          <div className="rounded-xl border border-line bg-raised px-6 py-10">
            <StateView
              title="No visits in this range yet"
              description="Add the script to your site. The first visit shows up here within seconds."
            />
            <div className="mx-auto mt-2 max-w-xl">
              <InstallPanel
                projectId={projectId}
                publicKey={publicKey}
                guideHref={onboardingHref(projectId, 'install')}
              />
            </div>
          </div>
        ) : (
          <>
            <Chart data={data} range={range} />
            <RecentSessions projectId={projectId} range={range} />
          </>
        )}
        {query.isError && data ? (
          <p role="alert" className="text-sm text-accent-ink">
            Could not refresh. Showing the last data. {query.error.message}
          </p>
        ) : null}
      </div>
    </div>
  );
}
