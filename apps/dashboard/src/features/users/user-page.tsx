import type { EraseResult, SessionSummary } from '@app/shared';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  formatDateTime,
  formatDuration,
  formatNumber,
  isoUtc,
  personName,
} from '../../shared/format.ts';
import { Button } from '../../shared/ui/button.tsx';
import { DataList } from '../../shared/ui/data-list.tsx';
import { Stat, StatSkeleton } from '../../shared/ui/stat.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { useScope } from '../../shared/state/scope.ts';
import { useUser, useUserSessions } from './api.ts';
import { ErasePerson } from '../privacy/erase-person.tsx';
import { useAnonymize } from '../privacy/api.ts';

const COLUMNS =
  'grid items-center gap-4 px-4 grid-cols-[1fr_5rem] md:grid-cols-[11rem_1fr_6rem_5rem_5rem]';

function SessionRow({ s }: { s: SessionSummary }) {
  const device = [s.browser, s.os].filter(Boolean).join(' on ');
  return (
    <Link
      to={`/sessions/${encodeURIComponent(s.id)}`}
      className={`${COLUMNS} h-full hover:bg-sunken`}
    >
      <time className="text-sm" dateTime={isoUtc(s.startedAt)} title={isoUtc(s.startedAt)}>
        {formatDateTime(s.startedAt)}
      </time>
      <span className="hidden min-w-0 md:block">
        <span className="block truncate text-sm">
          {s.entryRoute ?? '-'}
          {s.exitRoute && s.exitRoute !== s.entryRoute ? ` → ${s.exitRoute}` : ''}
        </span>
        <span className="block truncate text-xs text-muted">{device || s.device || ''}</span>
      </span>
      <span className="hidden text-right text-sm tabular-nums md:block">
        {formatDuration(s.durationMs)}
      </span>
      <span className="text-right text-sm tabular-nums">{formatNumber(s.pageviews)}</span>
      <span
        className={`hidden text-right text-sm tabular-nums md:block ${s.errors > 0 ? 'text-accent-ink' : 'text-muted'}`}
      >
        {formatNumber(s.errors)}
      </span>
    </Link>
  );
}

export function UserPage() {
  const anonymize = useAnonymize();
  const { projectId } = useScope();
  const [erased, setErased] = useState<EraseResult | null>(null);
  const { id = '' } = useParams();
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
    <section className="flex h-full min-h-0 flex-col gap-4">
      <header className="px-4 pt-6">
        <Link to="/users" className="text-sm text-muted hover:text-ink">
          ← Users
        </Link>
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
            <Stat label="Sessions" value={formatNumber(u.sessions)} />
            <Stat label="Pageviews" value={formatNumber(u.pageviews)} />
            <Stat label="Errors" value={formatNumber(u.errors)} alert={u.errors > 0} />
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

      <div className="flex min-h-0 flex-1 flex-col">
        <div
          className={`${COLUMNS} h-8 shrink-0 text-xs font-medium text-muted`}
          aria-hidden="true"
        >
          <span>Started</span>
          <span className="hidden md:block">Route</span>
          <span className="hidden text-right md:block">Duration</span>
          <span className="text-right">Pageviews</span>
          <span className="hidden text-right md:block">Errors</span>
        </div>
        <div className="min-h-0 flex-1">
          <DataList
            label="Sessions"
            query={sessions}
            getKey={(s: SessionSummary) => s.id}
            renderRow={(s: SessionSummary) => <SessionRow s={s} />}
            idle={{ title: 'Not ready yet' }}
            empty={{ title: 'No sessions', description: 'This person has no recorded sessions.' }}
          />
        </div>
      </div>
    </section>
  );
}
