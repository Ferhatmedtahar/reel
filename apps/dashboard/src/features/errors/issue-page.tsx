import type { IssueStatus, Occurrence } from '@app/shared';
import { Link, useParams } from 'react-router';
import { formatDateTime, formatNumber, isoUtc } from '../../shared/format.ts';
import { Button } from '../../shared/ui/button.tsx';
import { DataList } from '../../shared/ui/data-list.tsx';
import { Stat, StatSkeleton } from '../../shared/ui/stat.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { useIssue, useOccurrences, useSetIssueStatus } from './api.ts';

const COLUMNS =
  'grid items-center gap-4 px-4 grid-cols-[1fr_5rem] md:grid-cols-[11rem_9rem_1fr_5rem]';

function OccurrenceRow({ o }: { o: Occurrence }) {
  return (
    <div className={`${COLUMNS} h-full hover:bg-sunken`}>
      <time className="text-sm" dateTime={isoUtc(o.ts)} title={isoUtc(o.ts)}>
        {formatDateTime(o.ts)}
      </time>
      <span className="hidden truncate text-sm text-muted md:block">{o.route ?? '-'}</span>
      <span className="hidden truncate text-sm md:block" title={o.message}>
        {o.source === 'server' ? (
          <span className="mr-2 rounded border-2 border-line bg-raised px-1.5 py-0.5 text-xs font-medium text-muted">
            Backend
          </span>
        ) : null}
        {o.message}
      </span>
      {o.sessionId ? (
        <Link
          to={`/sessions/${encodeURIComponent(o.sessionId)}?at=${o.ts}`}
          className="text-right text-sm font-medium text-accent-ink hover:underline"
          aria-label={`Watch the session where this happened at ${formatDateTime(o.ts)}`}
        >
          Watch
        </Link>
      ) : (
        <span
          className="text-right text-sm text-muted"
          title={
            o.traceId
              ? `Trace ${o.traceId}: shown in the session that made this request`
              : undefined
          }
        >
          No session
        </span>
      )}
    </div>
  );
}

const ACTIONS: Record<IssueStatus, { to: IssueStatus; label: string }[]> = {
  open: [
    { to: 'resolved', label: 'Resolve' },
    { to: 'ignored', label: 'Ignore' },
  ],
  resolved: [{ to: 'open', label: 'Reopen' }],
  ignored: [{ to: 'open', label: 'Reopen' }],
};

export function IssuePage() {
  const { id = '' } = useParams();
  const issue = useIssue(id);
  const occurrences = useOccurrences(id);
  const setStatus = useSetIssueStatus(id);

  if (issue.isError) {
    const notFound = (issue.error as { status?: number }).status === 404;
    return (
      <StateView
        tone={notFound ? 'neutral' : 'error'}
        title={notFound ? 'Issue not found' : 'Could not load this issue'}
        description={notFound ? 'It may have been deleted with its project.' : issue.error.message}
        action={
          notFound ? (
            <Link
              to="/errors"
              className="inline-flex h-9 items-center rounded-lg border-2 border-line bg-raised px-3.5 text-sm font-semibold shadow-neo-sm"
            >
              Back to errors
            </Link>
          ) : (
            <Button variant="primary" onClick={() => void issue.refetch()}>
              Try again
            </Button>
          )
        }
      />
    );
  }

  const i = issue.data;
  return (
    <section className="flex h-full min-h-0 flex-col gap-4 overflow-auto">
      <header className="px-4 pt-6">
        <Link to="/errors" className="text-sm text-muted hover:text-ink">
          ← Errors
        </Link>
        {i ? (
          <>
            <h1 className="mt-2 break-words text-xl font-semibold tracking-tight">{i.title}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="rounded-md border-2 border-line bg-raised px-2 py-1 text-xs font-medium capitalize">
                {i.status}
              </span>
              {ACTIONS[i.status].map((a) => (
                <Button
                  key={a.to}
                  className="h-8 text-xs"
                  disabled={setStatus.isPending}
                  onClick={() => setStatus.mutate(a.to)}
                >
                  {a.label}
                </Button>
              ))}
              {setStatus.isError ? (
                <span role="alert" className="text-sm text-accent-ink">
                  {setStatus.error.message}
                </span>
              ) : null}
            </div>
          </>
        ) : (
          <div
            role="status"
            aria-label="Loading issue"
            className="mt-2 h-12 w-80 animate-pulse rounded-lg bg-raised"
          />
        )}
      </header>

      <div className="grid grid-cols-2 gap-3 px-4 md:grid-cols-4">
        {i ? (
          <>
            <Stat label="Occurrences" value={formatNumber(i.count)} alert />
            <Stat label="Users affected" value={formatNumber(i.usersAffected)} />
            <Stat label="First seen" value={formatDateTime(i.firstSeen)} />
            <Stat label="Last seen" value={formatDateTime(i.lastSeen)} />
          </>
        ) : (
          Array.from({ length: 4 }, (_, n) => <StatSkeleton key={n} />)
        )}
      </div>

      {i ? (
        <div className="flex flex-col gap-3 px-4">
          <div className="rounded-xl border-2 border-line bg-raised shadow-neo p-4">
            <h2 className="text-sm font-medium">Latest stack</h2>
            {i.latest?.stack ? (
              <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono text-xs">
                {i.latest.stack}
              </pre>
            ) : (
              <p className="mt-2 text-sm text-muted">No stack was captured for this error.</p>
            )}
            {i.latest?.requestId ? (
              <p className="mt-3 text-xs text-muted">
                A request failed just before this error. Request id{' '}
                <code className="font-mono">{i.latest.requestId}</code>
              </p>
            ) : null}
          </div>
          <div className="rounded-xl border-2 border-line bg-raised shadow-neo p-4">
            <h2 className="text-sm font-medium">Alerts sent</h2>
            {i.alerts.length === 0 ? (
              <p className="mt-2 text-sm text-muted">None for this issue.</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1">
                {i.alerts.map((a, n) => (
                  <li key={n} className="flex justify-between gap-3 text-sm">
                    <span>
                      {a.type.replace('_', ' ')} via {a.channel}
                    </span>
                    <span className={a.status === 'failed' ? 'text-accent-ink' : 'text-muted'}>
                      {a.status.replace('_', ' ')} · {formatDateTime(a.sentAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}

      <div className="flex min-h-96 flex-1 flex-col">
        <h2 className="px-4 pb-2 text-sm font-medium">Occurrences</h2>
        <div
          className={`${COLUMNS} h-8 shrink-0 text-xs font-medium text-muted`}
          aria-hidden="true"
        >
          <span>When</span>
          <span className="hidden md:block">Route</span>
          <span className="hidden md:block">Message</span>
        </div>
        <div className="min-h-0 flex-1">
          <DataList
            label="Occurrences"
            query={occurrences}
            getKey={(o: Occurrence) => o.id}
            renderRow={(o: Occurrence) => <OccurrenceRow o={o} />}
            idle={{ title: 'Not ready yet' }}
            empty={{
              title: 'No occurrences',
              description: 'They may have been removed by retention.',
            }}
          />
        </div>
      </div>
    </section>
  );
}
