import type { SessionListItem } from '@app/shared';
import { IconArrowRight, IconPlayerPlay } from '@tabler/icons-react';
import { Link } from 'react-router';
import {
  FLAG_LABELS,
  formatDuration,
  formatNumber,
  formatRelative,
  isoUtc,
  personName,
} from '../../shared/format.ts';
import { columnsFor, OPEN_LINK, WATCH_LINK } from '../../shared/ui/data-table.tsx';
import { ClientIcons } from './client-icons.tsx';
import { SessionPreview } from './replay-preview.tsx';

const col = columnsFor<SessionListItem>();
export const sessionHref = (id: string) => `/sessions/${encodeURIComponent(id)}`;

/** Columns for a list of sessions. Build once per `anonymize` value (the table needs a stable array). */
export function sessionColumns(anonymize: boolean) {
  return col.columns([
    col.display({
      id: 'preview',
      header: () => <span className="sr-only">Preview</span>,
      cell: (c) => (
        <SessionPreview sessionId={c.row.original.id} recorded={c.row.original.hasReplay} />
      ),
    }),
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
          <span className="block min-w-0 max-w-72">
            <span className="block truncate font-semibold">{personName(s, anonymize)}</span>
            <span className="mt-0.5 flex items-center gap-2">
              <ClientIcons browser={s.browser} os={s.os} device={s.device} />
              <span className="truncate text-xs text-muted">{s.entryRoute ?? '-'}</span>
            </span>
            {s.flags.length > 0 ? (
              <span className="mt-1 flex flex-wrap gap-1">
                {s.flags.map((f) => (
                  <span
                    key={f}
                    className="rounded border border-line bg-accent-soft px-1.5 text-[11px] font-semibold text-accent-ink"
                  >
                    {FLAG_LABELS[f] ?? f}
                  </span>
                ))}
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
          className={`tabular-nums ${c.getValue() > 0 ? 'font-semibold text-accent-ink' : 'text-muted'}`}
        >
          {formatNumber(c.getValue())}
        </span>
      ),
    }),
    col.display({
      id: 'action',
      header: () => <span className="sr-only">Open</span>,
      cell: (c) => {
        const s = c.row.original;
        return (
          <span className="flex justify-end">
            {s.hasReplay ? (
              <Link
                to={sessionHref(s.id)}
                className={WATCH_LINK}
                aria-label={`Watch the session from ${formatRelative(s.startedAt)}`}
              >
                <IconPlayerPlay size={14} stroke={2} aria-hidden="true" />
                Watch
              </Link>
            ) : (
              <Link
                to={sessionHref(s.id)}
                className={OPEN_LINK}
                aria-label={`Open the session from ${formatRelative(s.startedAt)}`}
              >
                <IconArrowRight size={16} stroke={2} aria-hidden="true" />
              </Link>
            )}
          </span>
        );
      },
    }),
  ]);
}
