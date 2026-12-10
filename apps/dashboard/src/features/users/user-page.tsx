import type { EraseResult, SessionSummary } from '@app/shared';
import { useState } from 'react';
import { IconArrowRight } from '@tabler/icons-react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  formatDateTime,
  formatDuration,
  formatNumber,
  isoUtc,
  personName,
} from '../../shared/format.ts';
import { BackLink } from '../../shared/ui/back-link.tsx';
import { Button } from '../../shared/ui/button.tsx';
import { columnsFor, OPEN_LINK } from '../../shared/ui/data-table.tsx';
import { InfiniteTable } from '../../shared/ui/infinite-table.tsx';
import { SessionPreview } from '../sessions/replay-preview.tsx';
import { Stat, StatSkeleton } from '../../shared/ui/stat.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { useScope } from '../../shared/state/scope.ts';
import { useUser, useUserSessions } from './api.ts';
import { ErasePerson } from '../privacy/erase-person.tsx';
import { useAnonymize } from '../privacy/api.ts';

const col = columnsFor<SessionSummary>();
const sessionHref = (id: string) => `/sessions/${encodeURIComponent(id)}`;

const SESSION_COLUMNS = col.columns([
  col.display({
    id: 'preview',
    header: () => <span className="sr-only">Preview</span>,
    cell: (c) => <SessionPreview sessionId={c.row.original.id} />,
  }),
  col.accessor('startedAt', {
    id: 'started',
    header: 'Started',
    cell: (c) => (
      <time
        className="whitespace-nowrap"
        dateTime={isoUtc(c.getValue())}
        title={isoUtc(c.getValue())}
      >
        {formatDateTime(c.getValue())}
      </time>
    ),
  }),
  col.display({
    id: 'route',
    header: 'Route',
    cell: (c) => {
      const s = c.row.original;
      const device = [s.browser, s.os].filter(Boolean).join(' on ');
      return (
        <span className="block min-w-0 max-w-72">
          <span className="block truncate">
            {s.entryRoute ?? '-'}
            {s.exitRoute && s.exitRoute !== s.entryRoute ? ` → ${s.exitRoute}` : ''}
          </span>
          <span className="block truncate text-xs text-muted">{device || s.device || ''}</span>
        </span>
      );
    },
  }),
  col.accessor('durationMs', {
    id: 'duration',
    header: 'Duration',
    cell: (c) => <span className="tabular-nums">{formatDuration(c.getValue())}</span>,
  }),
  col.accessor('pageviews', {
    id: 'pageviews',
    header: 'Pageviews',
    cell: (c) => <span className="tabular-nums">{formatNumber(c.getValue())}</span>,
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
    id: 'action',
    header: () => <span className="sr-only">Open</span>,
    cell: (c) => (
      <span className="flex justify-end">
        <Link
          to={sessionHref(c.row.original.id)}
          className={OPEN_LINK}
          aria-label={`Open the session from ${formatDateTime(c.row.original.startedAt)}`}
        >
          <IconArrowRight size={16} stroke={2.5} aria-hidden="true" />
        </Link>
      </span>
    ),
  }),
]);

export function UserPage() {
  const anonymize = useAnonymize();
  const { projectId } = useScope();
  const [erased, setErased] = useState<EraseResult | null>(null);
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const user = useUser(id);
  const sessions = useUserSessions(id);

  // Checked before the error state: once the person is erased, the refetch of their page is a 404.
  if (erased) {
    return (
      <StateView
        title="Data deleted"
        description={`${formatNumber(erased.visitors)} visitor(s), ${formatNumber(erased.sessions)} session(s), ${formatNumber(erased.events)} event(s), ${formatNumber(erased.requests)} request(s), ${formatNumber(erased.errorOccurrences)} error(s) and ${formatNumber(erased.replayFiles)} recording file(s) were removed.`}
        action={
          <Link
            to="/users"
            className="inline-flex h-9 items-center rounded-lg bg-raised px-3.5 text-sm font-semibold hover:bg-sunken"
          >
            Back to users
          </Link>
        }
      />
    );
  }

  if (user.isError) {
    const notFound = (user.error as { status?: number }).status === 404;
    return (
      <StateView
        tone={notFound ? 'neutral' : 'error'}
        title={notFound ? 'User not found' : 'Could not load this user'}
        description={notFound ? 'They may have been deleted.' : user.error.message}
        action={
          notFound ? (
            <Link
              to="/users"
              className="inline-flex h-9 items-center rounded-lg border-2 border-line bg-raised px-3.5 text-sm font-semibold shadow-neo-sm"
            >
              Back to users
            </Link>
          ) : (
            <Button variant="primary" onClick={() => void user.refetch()}>
              Try again
            </Button>
          )
        }
      />
    );
  }

  const u = user.data;
  return (
    <section className="flex h-full min-h-0 flex-col gap-4 overflow-auto">
      <header className="px-4 pt-6">
        <BackLink to="/users" label="Users" />
        {u ? (
          <>
            <h1 className="mt-2 truncate text-xl font-semibold tracking-tight">
              {personName(u, anonymize)}
            </h1>
            <p className="mt-1 text-sm text-muted">
              First seen <time title={isoUtc(u.firstSeen)}>{formatDateTime(u.firstSeen)}</time> ·
              last seen <time title={isoUtc(u.lastSeen)}>{formatDateTime(u.lastSeen)}</time>
            </p>
            {projectId ? (
              <div className="mt-3">
                <ErasePerson
                  person={u}
                  projectId={projectId}
                  anonymize={anonymize}
                  onErased={setErased}
                />
              </div>
            ) : null}
          </>
        ) : (
          <div
            role="status"
            aria-label="Loading user"
            className="mt-2 h-12 w-64 animate-pulse rounded-lg bg-raised"
          />
        )}
      </header>

      <div className="grid grid-cols-2 gap-3 px-4 md:grid-cols-4">
        {u ? (
          <>
            <Stat label="Sessions" info="Visits by this person." value={formatNumber(u.sessions)} />
            <Stat
              label="Pageviews"
              info="Pages this person opened, across all visits."
              value={formatNumber(u.pageviews)}
            />
            <Stat
              label="Errors"
              info="Errors this person ran into."
              value={formatNumber(u.errors)}
              alert={u.errors > 0}
            />
            <div className="min-h-24 rounded-xl border-2 border-line bg-raised shadow-neo p-4">
              <span className="text-xs font-medium text-muted">Top routes</span>
              {u.topRoutes.length === 0 ? (
                <p className="mt-2 text-sm text-muted">None yet</p>
              ) : (
                <ul className="mt-1 flex flex-col gap-0.5">
                  {u.topRoutes.slice(0, 3).map((r) => (
                    <li key={r.route} className="flex justify-between gap-2 text-sm">
                      <span className="truncate">{r.route}</span>
                      <span className="tabular-nums text-muted">{formatNumber(r.views)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        ) : (
          Array.from({ length: 4 }, (_, i) => <StatSkeleton key={i} />)
        )}
      </div>

      <div className="flex flex-col gap-3 px-4 pb-8">
        <h2 className="text-base font-bold">Sessions</h2>
        <InfiniteTable
          label="Sessions"
          query={sessions}
          columns={SESSION_COLUMNS}
          getRowId={(s) => s.id}
          mobileHidden={['preview', 'route', 'duration']}
          onRowClick={(s) => void navigate(sessionHref(s.id))}
          idle={{ title: 'Not ready yet' }}
          empty={{ title: 'No sessions', description: 'This person has no recorded sessions.' }}
        />
      </div>
    </section>
  );
}
