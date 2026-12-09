import { IconFlame } from '@tabler/icons-react';
import { HEATMAP_KINDS, VIEWPORT_CLASSES, type HeatmapKind, type ViewportClass } from '@app/shared';
import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { useEffect, useState } from 'react';
import { formatNumber } from '../../shared/format.ts';
import { useScope } from '../../shared/state/scope.ts';
import { Button } from '../../shared/ui/button.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { useRoutes } from '../analytics/api.ts';
import { AnalyticsPage } from '../scope/analytics-page.tsx';
import { useHeatmap } from './api.ts';
import { HeatmapStage } from './heatmap-stage.tsx';

const KIND_LABEL: Record<HeatmapKind, string> = {
  click: 'Clicks',
  move: 'Attention (mouse proxy)',
  scroll: 'Scroll depth',
};
const VIEWPORT_LABEL: Record<ViewportClass, string> = {
  mobile: 'Mobile',
  tablet: 'Tablet',
  desktop: 'Desktop',
};

function Segmented<T extends string>({
  label,
  value,
  options,
  names,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  names: Record<T, string>;
  onChange: (v: T) => void;
}) {
  return (
    <ToggleGroup
      aria-label={label}
      value={[value]}
      onValueChange={(v) => {
        const next = v[0] as T | undefined;
        if (next) onChange(next);
      }}
      className="flex w-fit gap-1 rounded-lg border-2 border-line bg-raised p-1"
    >
      {options.map((o) => (
        <Toggle
          key={o}
          value={o}
          className="h-7 rounded-md px-2.5 text-xs font-medium text-muted hover:text-ink data-[pressed]:bg-accent data-[pressed]:text-on-accent"
        >
          {names[o]}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

function Body({ projectId }: { projectId: string }) {
  const range = useScope((s) => s.range);
  const routes = useRoutes(projectId, range);
  const [route, setRoute] = useState('');
  const [viewport, setViewport] = useState<ViewportClass>('desktop');
  const [kind, setKind] = useState<HeatmapKind>('click');
  const options = routes.data?.routes.map((r) => r.route) ?? [];

  // Default to the busiest route, and recover when the range no longer has the chosen one.
  useEffect(() => {
    if (options.length > 0 && !options.includes(route)) setRoute(options[0]!);
  }, [options, route]);

  const map = useHeatmap(projectId, range, route, viewport, kind);

  if (routes.isPending) {
    return (
      <div
        role="status"
        aria-label="Loading routes"
        className="mx-4 h-96 animate-pulse rounded-xl bg-raised"
      />
    );
  }
  if (routes.isError) {
    return (
      <StateView
        tone="error"
        title="Could not load routes"
        description={routes.error.message}
        action={
          <Button variant="primary" onClick={() => void routes.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  if (options.length === 0) {
    return (
      <StateView
        title="No pages in this range"
        description="Heatmaps appear once visitors view pages with the install snippet."
      />
    );
  }

  const m = map.data;
  const empty = m && (m.kind === 'scroll' ? m.pages === 0 : m.cells.length === 0);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-3 px-4 pb-3">
        <label className="flex items-center gap-2 text-sm text-muted">
          Page
          <select
            value={route}
            onChange={(e) => setRoute(e.target.value)}
            className="h-9 max-w-64 rounded-lg border-2 border-line bg-raised px-2 text-sm text-ink"
          >
            {options.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <Segmented
          label="Screen size"
          value={viewport}
          options={VIEWPORT_CLASSES}
          names={VIEWPORT_LABEL}
          onChange={setViewport}
        />
        <Segmented
          label="Map"
          value={kind}
          options={HEATMAP_KINDS}
          names={KIND_LABEL}
          onChange={setKind}
        />
        {m ? (
          <span className="text-xs text-muted">
            {formatNumber(m.pages)} page {m.pages === 1 ? 'view' : 'views'}
          </span>
        ) : null}
      </div>
      {kind === 'move' ? (
        <p className="px-4 pb-2 text-xs text-muted">
          Where the mouse spent time. It hints at attention; it is not eye tracking.
        </p>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-6">
        {map.isPending ? (
          <div
            role="status"
            aria-label="Loading heatmap"
            className="h-96 animate-pulse rounded-xl bg-raised"
          />
        ) : map.isError ? (
          <StateView
            tone="error"
            title="Could not load this heatmap"
            description={map.error.message}
            action={
              <Button variant="primary" onClick={() => void map.refetch()}>
                Try again
              </Button>
            }
          />
        ) : empty ? (
          <StateView
            title="Nothing to show yet"
            description={`No ${KIND_LABEL[kind].toLowerCase()} data for ${route} on ${VIEWPORT_LABEL[viewport].toLowerCase()} in this range. Data arrives when visitors leave a page.`}
          />
        ) : m ? (
          <HeatmapStage map={m} />
        ) : null}
      </div>
    </div>
  );
}

export function HeatmapsPage() {
  return (
    <AnalyticsPage
      icon={IconFlame}
      title="Heatmaps"
      description="Where people click, move and how far they scroll, per page and screen size."
    >
      {(project) => <Body projectId={project.id} />}
    </AnalyticsPage>
  );
}
