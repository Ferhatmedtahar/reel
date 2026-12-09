import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useRef } from 'react';
import { StateView } from '../../shared/ui/state-view.tsx';
import { clock, type Marker } from './replay-model.ts';

const KIND_LABEL: Record<Marker['kind'], string> = {
  pageview: 'Page',
  error: 'Error',
  request: 'Failed request',
  rage_click: 'Rage click',
  dead_click: 'Dead click',
  custom: 'Event',
  log: 'Console',
  server_request: 'Backend request',
  server_error: 'Backend error',
  mark: 'Note',
};

const ROW = 52;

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
  markers,
  currentMs,
  onSeek,
  onRemoveMark,
  loading,
  error,
  onRetry,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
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
            className="rounded-lg border-2 border-line bg-raised px-3 py-2 text-sm font-semibold shadow-neo-sm"
            onClick={onRetry}
          >
            Try again
          </button>
        }
      />
    );
  }
  if (markers.length === 0) {
    return (
      <StateView
        title="Nothing recorded"
        description="Pages, errors and failed requests of this session show up here."
      />
    );
  }

  return (
    <div ref={scrollRef} className="h-full overflow-auto" role="list" aria-label="Session timeline">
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
  );
}
