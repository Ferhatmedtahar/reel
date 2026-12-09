import type { SessionListItem } from '@app/shared';
import { IconPlayerPlay } from '@tabler/icons-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import {
  FLAG_LABELS,
  formatDuration,
  formatNumber,
  formatRelative,
  isoUtc,
  personName,
} from '../../shared/format.ts';
import type { Range } from '../../shared/state/scope.ts';
import { columnsFor, DataTable, WATCH_LINK } from '../../shared/ui/data-table.tsx';
import { Section } from '../../shared/ui/section.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { useAnonymize } from '../privacy/api.ts';
import { useRecentSessions } from './api.ts';

const col = columnsFor<SessionListItem>();

function buildColumns(anonymize: boolean) {
  return col.columns([
    col.accessor('startedAt', {
      id: 'started',
      header: 'Started',
      cell: (c) => (
        <time
          dateTime={isoUtc(c.getValue())}
          title={isoUtc(c.getValue())}
          className="whitespace-nowrap"
        >
          {formatRelative(c.getValue())}
        </time>
      ),
    }),
    col.display({
      id: 'visitor',
      header: 'Visitor',
      cell: (c) => {
        const s = c.row.original;
        return (
          <span className="block min-w-0 max-w-56">
            <span className="block truncate font-semibold">{personName(s, anonymize)}</span>
            <span className="block truncate text-xs text-muted">
              {[s.entryRoute, s.browser, s.device].filter(Boolean).join(' · ') || '-'}
            </span>
            {s.flags.length > 0 ? (
              <span className="block truncate text-xs text-accent-ink">
                {s.flags.map((f) => FLAG_LABELS[f] ?? f).join(' · ')}
              </span>
            ) : null}
          </span>
        );
      },
    }),
    col.accessor('durationMs', {
      id: 'duration',
      header: 'Duration',
      cell: (c) => <span className="tabular-nums">{formatDuration(c.getValue())}</span>,
    }),
    col.accessor('errors', {
      id: 'errors',
      header: 'Errors',
      cell: (c) => (
        <span
          className={`tabular-nums ${c.getValue() > 0 ? 'font-bold text-accent-ink' : 'text-muted'}`}
        >
          {formatNumber(c.getValue())}
        </span>
      ),
    }),
    col.display({
      id: 'watch',
      header: () => <span className="sr-only">Replay</span>,
      cell: (c) => {
        const s = c.row.original;
        return s.hasReplay ? (
          <Link
            to={`/sessions/${encodeURIComponent(s.id)}`}
            className={WATCH_LINK}
            aria-label={`Watch the session from ${formatRelative(s.startedAt)}`}
          >
            <IconPlayerPlay size={14} stroke={2.5} aria-hidden="true" />
            Watch
          </Link>
        ) : (
          <Link
            to={`/sessions/${encodeURIComponent(s.id)}`}
            className="text-xs font-semibold text-muted hover:text-ink"
          >
            Details
          </Link>
        );
      },
    }),
  ]);
}

/** Overview card: the five newest sessions, each one click from its replay. */
export function RecentSessions({ projectId, range }: { projectId: string; range: Range }) {
  const query = useRecentSessions(projectId, range, 5);
  const anonymize = useAnonymize();
  // The table needs a stable columns array; it only changes when the anonymize preference does.
  const columns = useMemo(() => buildColumns(anonymize), [anonymize]);
  return (
    <Section
      icon={IconPlayerPlay}
      title="Latest replays"
      description="The five newest sessions in this range."
      action={
        <Link to="/sessions" className="text-sm font-semibold text-accent-ink hover:underline">
          All sessions
        </Link>
      }
    >
      {query.isPending ? (
        <div
          role="status"
          aria-label="Loading sessions"
          className="h-48 animate-pulse rounded-xl border-2 border-line/30 bg-sunken"
        />
      ) : query.isError ? (
        <StateView tone="error" title="Could not load sessions" description={query.error.message} />
      ) : query.data.items.length === 0 ? (
        <StateView
          title="No sessions in this range"
          description="Try a longer range, or check the install snippet."
        />
      ) : (
        <DataTable
          label="Latest sessions"
          data={query.data.items}
          columns={columns}
          getRowId={(s) => s.id}
          mobileHidden={['duration', 'errors']}
        />
      )}
    </Section>
  );
}
