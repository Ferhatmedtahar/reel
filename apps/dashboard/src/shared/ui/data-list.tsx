import type { Page } from '@app/shared';
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Button } from './button.tsx';
import { StateView } from './state-view.tsx';

interface Message {
  title: string;
  description?: string;
}

interface Props<T> {
  /** Accessible name of the list. */
  label: string;
  query: UseInfiniteQueryResult<InfiniteData<Page<T>>, Error>;
  getKey: (item: T) => string;
  renderRow: (item: T) => ReactNode;
  /** Fixed row height in px. Fixed so loading rows and real rows are the same size: no layout jump. */
  rowHeight?: number;
  idle: Message;
  empty: Message;
}

/**
 * The one list component. It owns every state:
 *   idle     query is disabled (e.g. no project chosen yet)
 *   loading  first page in flight: skeleton rows, same height as real rows
 *   error    first page failed: message + retry
 *   empty    loaded, zero rows
 *   list     virtualized rows, cursor paging by scrolling; a failed next page shows an inline retry
 */
export function DataList<T>({
  label,
  query,
  getKey,
  renderRow,
  rowHeight = 56,
  idle,
  empty,
}: Props<T>) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);

  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = query;
  // One extra row at the end is the "loading more" / "retry" row.
  const count = items.length + (hasNextPage || isFetchNextPageError ? 1 : 0);

  const virtualizer = useVirtualizer({
    count,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 8,
  });
  const virtualItems = virtualizer.getVirtualItems();
  const lastIndex = virtualItems.at(-1)?.index ?? -1;

  useEffect(() => {
    if (
      lastIndex >= items.length - 1 &&
      hasNextPage &&
      !isFetchingNextPage &&
      !isFetchNextPageError
    ) {
      void fetchNextPage();
    }
  }, [
    lastIndex,
    items.length,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  ]);

  if (query.status === 'pending' && query.fetchStatus === 'idle') {
    return <StateView title={idle.title} description={idle.description} />;
  }
  if (query.status === 'pending') {
    return (
      <div role="status" aria-label={`Loading ${label}`} aria-busy="true" className="flex flex-col">
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className="flex items-center px-4" style={{ height: rowHeight }}>
            <div className="h-3 w-full max-w-md animate-pulse rounded bg-raised" />
          </div>
        ))}
      </div>
    );
  }
  if (query.status === 'error') {
    return (
      <StateView
        tone="error"
        title="Could not load this list"
        description={query.error.message}
        action={
          <Button variant="primary" onClick={() => void query.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  if (items.length === 0) {
    return <StateView title={empty.title} description={empty.description} />;
  }

  return (
    <div ref={scrollRef} className="h-full overflow-auto" role="list" aria-label={label}>
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualItems.map((v) => {
          const item = items[v.index];
          return (
            <div
              key={item ? getKey(item) : 'more'}
              role="listitem"
              className="absolute left-0 top-0 w-full"
              style={{ height: v.size, transform: `translateY(${v.start}px)` }}
            >
              {item ? (
                renderRow(item)
              ) : isFetchNextPageError ? (
                <div className="flex h-full items-center justify-center gap-3 text-sm text-accent-ink">
                  Could not load more.
                  <Button onClick={() => void fetchNextPage()}>Retry</Button>
                </div>
              ) : (
                <div
                  className="flex h-full items-center justify-center text-sm text-muted"
                  aria-busy="true"
                >
                  Loading more…
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
