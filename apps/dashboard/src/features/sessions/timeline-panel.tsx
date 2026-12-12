import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StateView } from '../../shared/ui/state-view.tsx';
import { clock, type Marker } from './replay-model.ts';

const KIND_LABEL: Record<Marker['kind'], string> = {
  pageview: 'Page',
  error: 'Error',
  request: 'Request',
  rage_click: 'Rage click',
  dead_click: 'Dead click',
  custom: 'Event',
  log: 'Console',
  server_request: 'Backend request',
  server_error: 'Backend error',
  mark: 'Note',
};

const ROW = 52;

function Pairs({ title, values }: { title: string; values?: Record<string, string> }) {
  if (!values || Object.keys(values).length === 0) return null;
  return (
    <section>
      <h3 className="pb-1 text-xs font-medium text-muted">{title}</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-xs">
        {Object.entries(values).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="break-all">{String(v)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Body({ title, text }: { title: string; text?: string }) {
  if (!text) return null;
  return (
    <section>
      <h3 className="pb-1 text-xs font-medium text-muted">{title}</h3>
      <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md bg-raised p-2 font-mono text-xs">
        {text}
      </pre>
    </section>
  );
}

/** Headers and bodies the project chose to capture. Shown as text only, never as markup. */
function RequestDetails({ marker, onClose }: { marker: Marker; onClose: () => void }) {
  const d = marker.detail!;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Request details"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col gap-4 overflow-auto rounded-xl border bg-surface p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 break-all text-sm font-medium">{marker.label}</p>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-md px-2 py-1 text-xs text-muted hover:text-ink"
          >
            Close
          </button>
        </div>
        <Pairs title="Request headers" values={d.reqHeaders} />
        <Body title="Request body" text={d.reqBody} />
        <Pairs title="Response headers" values={d.resHeaders} />
        <Body title="Response body" text={d.resBody} />
      </div>
    </div>
  );
}

type Group = 'all' | 'pages' | 'console' | 'requests' | 'problems';

const GROUPS: { id: Group; label: string; kinds: Marker['kind'][] }[] = [
  { id: 'all', label: 'All', kinds: [] },
  { id: 'pages', label: 'Pages', kinds: ['pageview'] },
  { id: 'console', label: 'Console', kinds: ['log'] },
  { id: 'requests', label: 'Requests', kinds: ['request', 'server_request'] },
  {
    id: 'problems',
    label: 'Problems',
    kinds: ['error', 'server_error', 'rage_click', 'dead_click'],
  },
];

interface Props {
  markers: Marker[];
  currentMs: number;
  onSeek: (marker: Marker) => void;
  onRemoveMark: (id: string) => void;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

/** What happened in the session, in order. Click a row to jump to it. Virtualized: a session can be long. */
export function TimelinePanel({
  markers: allMarkers,
  currentMs,
  onSeek,
  onRemoveMark,
  loading,
  error,
  onRetry,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [details, setDetails] = useState<Marker | null>(null);
  const [group, setGroup] = useState<Group>('all');
  const counts = useMemo(() => {
    const c = {} as Record<Group, number>;
    for (const g of GROUPS) {
      c[g.id] =
        g.id === 'all'
          ? allMarkers.length
          : allMarkers.filter((m) => g.kinds.includes(m.kind)).length;
    }
    return c;
  }, [allMarkers]);
  const markers = useMemo(() => {
    const kinds = GROUPS.find((g) => g.id === group)!.kinds;
    return group === 'all' ? allMarkers : allMarkers.filter((m) => kinds.includes(m.kind));
  }, [allMarkers, group]);
  const virtualizer = useVirtualizer({
    count: markers.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW,
    overscan: 8,
  });

  // The row for "now" is the last one at or before the playhead.
  let activeIndex = -1;
  for (let i = 0; i < markers.length; i++) {
    if (markers[i]!.offsetMs <= currentMs) activeIndex = i;
    else break;
  }
  useEffect(() => {
    if (activeIndex >= 0) virtualizer.scrollToIndex(activeIndex, { align: 'auto' });
    // Follow the playhead, not every re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  if (loading) {
    return (
      <div role="status" aria-label="Loading timeline" aria-busy="true" className="flex flex-col">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex items-center px-3" style={{ height: ROW }}>
            <div className="h-3 w-full animate-pulse rounded bg-raised" />
          </div>
        ))}
      </div>
    );
  }
  if (error) {
    return (
      <StateView
        tone="error"
        title="Could not load the timeline"
        description={error}
        action={
          <button
            className="btn btn-quiet rounded-lg border px-3 py-2 text-sm font-medium"
            onClick={onRetry}
          >
            Try again
          </button>
        }
      />
    );
  }
  const chips = (
    <div role="tablist" aria-label="Filter the timeline" className="flex flex-wrap gap-1 px-3 pb-2">
      {GROUPS.map((g) => (
        <button
          key={g.id}
          type="button"
          role="tab"
          aria-selected={group === g.id}
          onClick={() => setGroup(g.id)}
          className={`rounded-md border px-2 py-0.5 text-xs ${group === g.id ? 'bg-accent-soft text-accent-ink' : 'text-muted hover:text-ink'}`}
        >
          {g.label} {counts[g.id]}
        </button>
      ))}
    </div>
  );
  if (markers.length === 0) {
    return (
      <>
        {chips}
        <StateView
          title={allMarkers.length === 0 ? 'Nothing recorded' : 'Nothing in this filter'}
          description={
            group === 'console'
              ? 'No console output was captured. Turn on more levels under Recording > Log capture; a change reaches visitors on their next page load.'
              : 'Pages, console output, errors and failed requests of this session show up here.'
          }
        />
      </>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {chips}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-auto"
        role="list"
        aria-label="Session timeline"
      >
        <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((v) => {
            const m = markers[v.index]!;
            const active = v.index === activeIndex;
            return (
              <div
                key={`${m.kind}-${m.id}`}
                role="listitem"
                className="absolute left-0 top-0 w-full"
                style={{ height: v.size, transform: `translateY(${v.start}px)` }}
              >
                <div
                  className={`flex h-full items-center gap-2 px-3 ${active ? 'bg-accent-soft' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => onSeek(m)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    aria-current={active ? 'true' : undefined}
                  >
                    <span className="w-10 shrink-0 text-xs tabular-nums text-muted">
                      {clock(m.offsetMs)}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={`block text-xs font-medium ${m.kind === 'error' || m.kind === 'server_error' || m.kind === 'request' || m.kind === 'server_request' || m.kind === 'rage_click' ? 'text-accent-ink' : 'text-muted'}`}
                      >
                        {KIND_LABEL[m.kind]}
                      </span>
                      <span className="block truncate text-sm" title={m.label}>
                        {m.label}
                      </span>
                    </span>
                  </button>
                  {m.detail ? (
                    <button
                      type="button"
                      onClick={() => setDetails(m)}
                      className="shrink-0 rounded-md px-2 py-1 text-xs text-muted hover:text-ink"
                      aria-label={`Show details of ${m.label}`}
                    >
                      Details
                    </button>
                  ) : null}
                  {m.kind === 'mark' ? (
                    <button
                      type="button"
                      onClick={() => onRemoveMark(m.id)}
                      className="shrink-0 rounded-md px-2 py-1 text-xs text-muted hover:text-ink"
                      aria-label={`Delete note: ${m.label}`}
                    >
                      Delete
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {details ? <RequestDetails marker={details} onClose={() => setDetails(null)} /> : null}
    </div>
  );
}
