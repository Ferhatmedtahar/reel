import { REPLAY_LEAD_IN_MS, type ReplayManifest, type SessionBehavior } from '@app/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  formatDateTime,
  FLAG_LABELS,
  formatDuration,
  formatNumber,
  isoUtc,
  personName,
} from '../../shared/format.ts';
import { BackLink } from '../../shared/ui/back-link.tsx';
import { Button } from '../../shared/ui/button.tsx';
import { Stat, StatSkeleton } from '../../shared/ui/stat.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import {
  loadRecording,
  useAddMark,
  useManifest,
  useMarks,
  useRemoveMark,
  useSession,
  useTimeline,
  type RecordingState,
} from './api.ts';
import { ReplayPlayer, type PlayerHandle } from './replay-player.tsx';
import { initialSeek, mergeChunks, seekTargetFor, toMarkers, type Marker } from './replay-model.ts';
import { TimelinePanel } from './timeline-panel.tsx';
import { useAnonymize } from '../privacy/api.ts';

/** Loads every chunk of a recording and reports what state that is in. */
function useRecording(sessionId: string, manifest: ReplayManifest | undefined): RecordingState {
  const [state, setState] = useState<RecordingState>({ status: 'loading', loaded: 0, total: 0 });
  useEffect(() => {
    if (!manifest) return;
    if (!manifest.available || manifest.firstTs === null) {
      setState({ status: 'none' });
      return;
    }
    const ctl = new AbortController();
    setState({ status: 'loading', loaded: 0, total: manifest.chunks.length });
    loadRecording(
      sessionId,
      manifest,
      (loaded, total) => setState({ status: 'loading', loaded, total }),
      ctl.signal,
    )
      .then((chunks) => {
        const events = mergeChunks(chunks);
        // rrweb needs a full snapshot and at least one more event to play anything.
        if (events.length < 2) setState({ status: 'none' });
        else setState({ status: 'ready', events, firstTs: manifest.firstTs! });
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return;
        const err = e as { status?: number; message?: string };
        // Retention removes chunks after the session row is written: a 404 here means "expired".
        if (err.status === 404) setState({ status: 'expired' });
        else setState({ status: 'error', message: err.message ?? 'Could not load the recording' });
      });
    return () => ctl.abort();
  }, [sessionId, manifest]);
  return state;
}

function NoRecording({ state, onRetry }: { state: RecordingState; onRetry: () => void }) {
  if (state.status === 'loading') {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading recording"
        className="flex h-full min-h-64 flex-col items-center justify-center gap-3 rounded-xl border-2 border-line bg-raised shadow-neo"
      >
        <div className="h-2 w-48 overflow-hidden rounded-full bg-sunken">
          <div
            className="h-full bg-accent transition-all"
            style={{ width: state.total ? `${(state.loaded / state.total) * 100}%` : '10%' }}
          />
        </div>
        <p className="text-sm text-muted">
          Loading recording{state.total ? ` (${state.loaded} of ${state.total})` : ''}
        </p>
      </div>
    );
  }
  if (state.status === 'expired') {
    return (
      <div className="rounded-xl border-2 border-line bg-raised shadow-neo">
        <StateView
          title="This recording has expired"
          description="Recordings are deleted after the retention period. The session facts and timeline are still here."
        />
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="rounded-xl border-2 border-line bg-raised shadow-neo">
        <StateView
          tone="error"
          title="Could not load the recording"
          description={state.message}
          action={
            <Button variant="primary" onClick={onRetry}>
              Try again
            </Button>
          }
        />
      </div>
    );
  }
  return (
    <div className="rounded-xl border-2 border-line bg-raised shadow-neo">
      <StateView
        title="No recording for this session"
        description="Recording may be turned off, the visitor may be outside the sample, or the session was too short."
      />
    </div>
  );
}

/** Mouse figures are a proxy for attention, not eye tracking, and the screen says so. */
function Behavior({ b }: { b: SessionBehavior }) {
  const top = b.hoverDwell[0];
  return (
    <div className="px-4">
      <details className="rounded-xl border-2 border-line bg-raised shadow-neo">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
          Attention (mouse proxy)
        </summary>
        <div className="px-4 pb-4">
          <p className="text-xs text-muted">
            Mouse position and hover time hint at what people looked at. They are not eye tracking.
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm md:grid-cols-5">
            {[
              ['Deepest scroll', `${b.scrollMaxPct}%`],
              ['Mouse distance', `${formatNumber(b.moveDistancePx)} px`],
              ['Direction changes', formatNumber(b.moveDirectionChanges)],
              ['Idle time', formatDuration(b.idleMs)],
              [
                'Time to first click',
                b.timeToFirstClickMs === null ? 'No click' : formatDuration(b.timeToFirstClickMs),
              ],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="font-medium tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          {top ? (
            <div className="mt-3">
              <h3 className="text-xs text-muted">Hovered longest</h3>
              <ul className="mt-1 text-sm">
                {b.hoverDwell.map((d) => (
                  <li key={d.selector} className="flex justify-between gap-3">
                    <code className="truncate font-mono text-xs" title={d.selector}>
                      {d.selector}
                    </code>
                    <span className="tabular-nums text-muted">{formatDuration(d.ms)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </details>
    </div>
  );
}

export function SessionPage() {
  const anonymize = useAnonymize();
  const { id = '' } = useParams();
  const [search] = useSearchParams();
  const session = useSession(id);
  const manifest = useManifest(id);
  const timeline = useTimeline(id);
  const marks = useMarks(id);
  const addMark = useAddMark(id);
  const removeMark = useRemoveMark(id);
  const [retry, setRetry] = useState(0);
  // `retry` is part of the manifest identity so "Try again" reloads the chunks.
  const recording = useRecording(
    id,
    useMemo(() => (manifest.data ? { ...manifest.data } : undefined), [manifest.data, retry]),
  );

  const [currentMs, setCurrentMs] = useState(0);
  const playerRef = useRef<PlayerHandle>(null);
  const [noteAt, setNoteAt] = useState<number | null>(null);
  const [note, setNote] = useState('');

  const ready = recording.status === 'ready' ? recording : null;
  const totalMs = ready
    ? ready.events[ready.events.length - 1]!.timestamp - ready.events[0]!.timestamp
    : 0;
  const markers = useMemo(
    () =>
      toMarkers(
        timeline.data?.items ?? [],
        marks.data?.items ?? [],
        ready?.firstTs ?? null,
        totalMs,
      ),
    [timeline.data, marks.data, ready?.firstTs, totalMs],
  );
  const startAt = useMemo(
    () => initialSeek(search, ready?.firstTs ?? null, totalMs),
    // Only the first open reads the link: later seeks must not be undone by a re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready?.firstTs, totalMs],
  );

  const seekToMarker = useCallback(
    (m: Marker) => playerRef.current?.seek(seekTargetFor(m, REPLAY_LEAD_IN_MS)),
    [],
  );

  if (session.isError) {
    const notFound = (session.error as { status?: number }).status === 404;
    return (
      <StateView
        tone={notFound ? 'neutral' : 'error'}
        title={notFound ? 'Session not found' : 'Could not load this session'}
        description={
          notFound ? 'It may have been deleted with its project.' : session.error.message
        }
        action={
          notFound ? (
            <Link
              to="/sessions"
              className="inline-flex h-9 items-center rounded-lg border-2 border-line bg-raised px-3.5 text-sm font-semibold shadow-neo-sm"
            >
              Back to sessions
            </Link>
          ) : (
            <Button variant="primary" onClick={() => void session.refetch()}>
              Try again
            </Button>
          )
        }
      />
    );
  }

  const s = session.data;
  return (
    <section className="flex h-full min-h-0 flex-col gap-3 overflow-auto">
      <header className="px-4 pt-6">
        <BackLink to="/sessions" label="Sessions" />
        {s ? (
          <>
            <h1 className="mt-2 truncate text-xl font-semibold tracking-tight">
              {personName(s, anonymize)} · {s.entryRoute ?? '/'}
            </h1>
            <p className="mt-1 text-sm text-muted">
              <time title={isoUtc(s.startedAt)}>{formatDateTime(s.startedAt)}</time> ·{' '}
              {[s.browser, s.os, s.device].filter(Boolean).join(' · ') || 'Unknown device'}
              {s.userId ? (
                <>
                  {' · '}
                  <Link to={`/users`} className="hover:text-ink">
                    All users
                  </Link>
                </>
              ) : null}
            </p>
            {s.flags.length > 0 ? (
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Patterns in this session">
                {s.flags.map((f) => (
                  <li
                    key={f}
                    className="rounded-md border-2 border-line bg-raised px-2 py-1 text-xs font-medium text-accent-ink"
                  >
                    {FLAG_LABELS[f] ?? f}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <div
            role="status"
            aria-label="Loading session"
            className="mt-2 h-12 w-64 animate-pulse rounded-lg bg-raised"
          />
        )}
      </header>

      <div className="grid grid-cols-2 gap-3 px-4 md:grid-cols-4">
        {s ? (
          <>
            <Stat
              label="Duration"
              info="Time from the first to the last event."
              value={formatDuration(s.durationMs)}
            />
            <Stat
              label="Pageviews"
              info="Pages opened during this visit."
              value={formatNumber(s.pageviews)}
            />
            <Stat
              label="Errors"
              info="Errors thrown during this visit."
              value={formatNumber(s.errors)}
              alert={s.errors > 0}
            />
            <Stat
              label="Rage clicks"
              info="Fast repeated clicks on one spot, a sign of frustration."
              value={formatNumber(s.rageClicks)}
              alert={s.rageClicks > 0}
            />
          </>
        ) : (
          Array.from({ length: 4 }, (_, i) => <StatSkeleton key={i} />)
        )}
      </div>

      {s ? <Behavior b={s.behavior} /> : null}

      <div className="grid min-h-[32rem] flex-1 grid-cols-1 gap-4 px-4 pb-4 lg:grid-cols-[1fr_22rem]">
        <div className="min-h-[28rem] min-w-0">
          {ready ? (
            <ReplayPlayer
              ref={playerRef}
              events={ready.events}
              markers={markers}
              startAt={startAt}
              onTime={setCurrentMs}
              onAddMark={(ms) => {
                setNoteAt(ms);
                setNote('');
              }}
            />
          ) : (
            <NoRecording state={recording} onRetry={() => setRetry((n) => n + 1)} />
          )}
          {noteAt !== null ? (
            <form
              className="mt-3 flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!note.trim()) return;
                addMark.mutate(
                  { offsetMs: noteAt, note: note.trim() },
                  { onSuccess: () => setNoteAt(null) },
                );
              }}
            >
              <input
                autoFocus
                value={note}
                maxLength={1000}
                onChange={(e) => setNote(e.target.value)}
                placeholder="What happens here?"
                aria-label="Note for this moment"
                className="h-9 min-w-0 flex-1 rounded-lg border-2 border-line bg-raised px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              />
              <Button type="submit" variant="primary" disabled={addMark.isPending || !note.trim()}>
                Save note
              </Button>
              <Button type="button" onClick={() => setNoteAt(null)}>
                Cancel
              </Button>
              {addMark.isError ? (
                <span role="alert" className="text-xs text-accent-ink">
                  {addMark.error.message}
                </span>
              ) : null}
            </form>
          ) : null}
        </div>

        <aside className="flex min-h-64 min-w-0 flex-col rounded-xl border-2 border-line bg-raised shadow-neo lg:max-h-[calc(100dvh-14rem)]">
          <h2 className="px-3 pb-1 pt-3 text-sm font-medium">Timeline</h2>
          <div className="min-h-0 flex-1">
            <TimelinePanel
              markers={markers}
              currentMs={currentMs}
              onSeek={seekToMarker}
              onRemoveMark={(markId) => removeMark.mutate(markId)}
              loading={timeline.isPending}
              error={timeline.isError ? timeline.error.message : null}
              onRetry={() => void timeline.refetch()}
            />
          </div>
        </aside>
      </div>
    </section>
  );
}
