import { IconPlayerPlay } from '@tabler/icons-react';
import type { SessionListItem } from '@app/shared';
import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  formatDateTime,
  formatDuration,
  formatNumber,
  FLAG_LABELS,
  isoUtc,
  personName,
} from '../../shared/format.ts';
import { useScope } from '../../shared/state/scope.ts';
import { DataList } from '../../shared/ui/data-list.tsx';
import { AnalyticsPage } from '../scope/analytics-page.tsx';
import { SESSION_FLAGS } from '@app/shared';
import { useSessions, type FlagFilter, type SessionFilter } from './api.ts';
import { useAnonymize } from '../privacy/api.ts';

const FILTERS: { id: SessionFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'errors', label: 'With errors' },
  { id: 'replay', label: 'With recording' },
];

const COLUMNS =
  'grid items-center gap-4 px-4 grid-cols-[1fr_4rem] md:grid-cols-[11rem_1fr_6rem_4rem_6rem]';

function SessionRow({ s }: { s: SessionListItem }) {
  const anonymize = useAnonymize();
  return (
    <Link
      to={`/sessions/${encodeURIComponent(s.id)}`}
      className={`${COLUMNS} h-full hover:bg-sunken`}
    >
      <time className="text-sm" dateTime={isoUtc(s.startedAt)} title={isoUtc(s.startedAt)}>
        {formatDateTime(s.startedAt)}
      </time>
      <span className="hidden min-w-0 md:block">
        <span className="block truncate text-sm font-medium">{personName(s, anonymize)}</span>
        <span className="block truncate text-xs text-muted">
          {s.entryRoute ?? '-'} · {[s.browser, s.device].filter(Boolean).join(' · ')}
        </span>
        {s.flags.length > 0 ? (
          <span className="block truncate text-xs text-accent-ink">
            {s.flags.map((f) => FLAG_LABELS[f] ?? f).join(' · ')}
          </span>
        ) : null}
      </span>
      <span className="hidden text-right text-sm tabular-nums md:block">
        {formatDuration(s.durationMs)}
      </span>
      <span
        className={`text-right text-sm tabular-nums ${s.errors > 0 ? 'text-accent-ink' : 'text-muted'}`}
      >
        {formatNumber(s.errors)}
      </span>
      <span className="hidden text-right text-xs text-muted md:block">
        {s.hasReplay ? 'Recorded' : 'No recording'}
      </span>
    </Link>
  );
}

function Body({ projectId }: { projectId: string }) {
  const range = useScope((s) => s.range);
  const [filter, setFilter] = useState<SessionFilter>('all');
  const [flag, setFlag] = useState<FlagFilter>('');
  const query = useSessions(projectId, range, filter, flag);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-3 px-4 pb-3">
        <ToggleGroup
          aria-label="Session filter"
          value={[filter]}
          onValueChange={(v) => {
            const next = v[0] as SessionFilter | undefined;
            if (next) setFilter(next);
          }}
          className="flex w-fit gap-1 rounded-lg border-2 border-line bg-raised p-1"
        >
          {FILTERS.map((f) => (
            <Toggle
              key={f.id}
              value={f.id}
              className="h-7 rounded-md px-2.5 text-xs font-medium text-muted hover:text-ink data-[pressed]:bg-accent data-[pressed]:text-on-accent"
            >
              {f.label}
            </Toggle>
          ))}
        </ToggleGroup>
        <label className="flex items-center gap-2 text-sm text-muted">
          Pattern
          <select
            value={flag}
            onChange={(e) => setFlag(e.target.value as FlagFilter)}
            className="h-9 rounded-lg border-2 border-line bg-raised px-2 text-sm text-ink"
          >
            <option value="">Any</option>
            {SESSION_FLAGS.map((f) => (
              <option key={f} value={f}>
                {FLAG_LABELS[f]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={`${COLUMNS} h-8 shrink-0 text-xs font-medium text-muted`} aria-hidden="true">
        <span>Started</span>
        <span className="hidden md:block">Visitor</span>
        <span className="hidden text-right md:block">Duration</span>
        <span className="text-right">Errors</span>
        <span className="hidden text-right md:block">Recording</span>
      </div>
      <div className="min-h-0 flex-1">
        <DataList
          label="Sessions"
          query={query}
          getKey={(s: SessionListItem) => s.id}
          renderRow={(s: SessionListItem) => <SessionRow s={s} />}
          idle={{ title: 'Pick a project' }}
          empty={{
            title: filter === 'all' ? 'No sessions yet' : 'No sessions match',
            description:
              filter === 'all'
                ? 'Visits appear here once the install snippet runs on your site.'
                : 'Try another filter or a longer time range.',
          }}
        />
      </div>
    </div>
  );
}

export function SessionsPage() {
  return (
    <AnalyticsPage
      icon={IconPlayerPlay}
      title="Sessions"
      description="Every visit, newest first. Open one to watch it."
    >
      {(project) => <Body projectId={project.id} />}
    </AnalyticsPage>
  );
}
