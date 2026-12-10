import type { Page } from '@app/shared';
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Button } from './button.tsx';
import { DataTable, type Columns } from './data-table.tsx';
import { StateView } from './state-view.tsx';

interface Message {
  title: string;
  description?: string;
}

interface Props<T extends object> {
  label: string;
  query: UseInfiniteQueryResult<InfiniteData<Page<T>>, Error>;
  columns: Columns<T>;
  getRowId: (row: T) => string;
  mobileHidden?: string[];
  onRowClick?: (row: T) => void;
  idle: Message;
  empty: Message;
}

/**
 * A paged list as a table. Owns every state: idle (query disabled), loading, error with retry, empty,
 * and the rows with a "Load more" footer while the server has more.
 */
export function InfiniteTable<T extends object>({
  label,
  query,
  columns,
  getRowId,
  mobileHidden,
  onRowClick,
  idle,
  empty,
}: Props<T>) {
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);

  if (query.status === 'pending') {
    return query.fetchStatus === 'idle' ? (
      <StateView title={idle.title} description={idle.description} />
    ) : (
      <div
        role="status"
        aria-label={`Loading ${label}`}
        className="h-64 animate-pulse rounded-xl border-2 border-line/30 bg-raised"
      />
    );
  }
  if (query.status === 'error') {
    return (
      <StateView
        tone="error"
        title={`Could not load ${label.toLowerCase()}`}
        description={query.error.message}
        action={
          <Button variant="primary" onClick={() => void query.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  if (items.length === 0) return <StateView title={empty.title} description={empty.description} />;

  const more = query.hasNextPage || query.isFetchNextPageError;
  return (
    <DataTable
      label={label}
      data={items}
      columns={columns}
      getRowId={getRowId}
      mobileHidden={mobileHidden}
      onRowClick={onRowClick}
      footer={
        more ? (
          <div className="flex items-center justify-between gap-3">
            <span
              className={`text-xs ${query.isFetchNextPageError ? 'text-accent-ink' : 'text-muted'}`}
            >
              {query.isFetchNextPageError ? 'Could not load more.' : `Showing ${items.length}`}
            </span>
            <Button
              className="h-8 text-xs"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              {query.isFetchingNextPage ? 'Loading…' : 'Load more'}
            </Button>
          </div>
        ) : undefined
      }
    />
  );
}
