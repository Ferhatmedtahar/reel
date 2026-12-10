import { IconArrowRight, IconUsers } from '@tabler/icons-react';
import type { UserSummary } from '@app/shared';
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { formatNumber, formatRelative, isoUtc, personName } from '../../shared/format.ts';
import { useScope } from '../../shared/state/scope.ts';
import { columnsFor, OPEN_LINK } from '../../shared/ui/data-table.tsx';
import { InfiniteTable } from '../../shared/ui/infinite-table.tsx';
import { useAnonymize } from '../privacy/api.ts';
import { AnalyticsPage } from '../scope/analytics-page.tsx';
import { useUsers } from './api.ts';

const col = columnsFor<UserSummary>();
const userHref = (id: string) => `/users/${encodeURIComponent(id)}`;
const num = (v: number, alert = false) => (
  <span className={`tabular-nums ${alert && v > 0 ? 'font-bold text-accent-ink' : ''}`}>
    {formatNumber(v)}
  </span>
);

function userColumns(anonymize: boolean) {
  return col.columns([
    col.display({
      id: 'person',
      header: 'Person',
      cell: (c) => {
        const u = c.row.original;
        const name = personName(u, anonymize);
        return (
          <span className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line bg-accent-soft text-xs font-bold uppercase text-accent-ink"
            >
              {name.slice(0, 1)}
            </span>
            <span className="min-w-0">
              <span className="block max-w-64 truncate font-semibold">{name}</span>
              <span
                className={`mt-0.5 inline-block rounded border px-1.5 text-[11px] font-semibold ${u.userId ? 'border-line/40 bg-accent-soft text-accent-ink' : 'border-line/20 bg-sunken text-muted'}`}
              >
                {u.userId ? 'Identified' : 'Anonymous'}
              </span>
            </span>
          </span>
        );
      },
    }),
    col.accessor('sessions', { header: 'Sessions', cell: (c) => num(c.getValue()) }),
    col.accessor('pageviews', { header: 'Pageviews', cell: (c) => num(c.getValue()) }),
    col.accessor('errors', { header: 'Errors', cell: (c) => num(c.getValue(), true) }),
    col.accessor('lastSeen', {
      id: 'lastSeen',
      header: 'Last seen',
      cell: (c) => (
        <time
          className="whitespace-nowrap text-muted"
          dateTime={isoUtc(c.getValue())}
          title={isoUtc(c.getValue())}
        >
          {formatRelative(c.getValue())}
        </time>
      ),
    }),
    col.display({
      id: 'action',
      header: () => <span className="sr-only">Open</span>,
      cell: (c) => (
        <span className="flex justify-end">
          <Link
            to={userHref(c.row.original.id)}
            className={OPEN_LINK}
            aria-label={`Open ${personName(c.row.original, anonymize)}`}
          >
            <IconArrowRight size={16} stroke={2.5} aria-hidden="true" />
          </Link>
        </span>
      ),
    }),
  ]);
}

function Body({ projectId }: { projectId: string }) {
  const range = useScope((s) => s.range);
  const query = useUsers(projectId, range);
  const anonymize = useAnonymize();
  const navigate = useNavigate();
  const columns = useMemo(() => userColumns(anonymize), [anonymize]);
  return (
    <div className="h-full overflow-auto px-4 pb-8">
      <InfiniteTable
        label="Users"
        query={query}
        columns={columns}
        getRowId={(u) => u.id}
        mobileHidden={['sessions', 'errors']}
        onRowClick={(u) => void navigate(userHref(u.id))}
        idle={{ title: 'Pick a project' }}
        empty={{
          title: 'No users in this range',
          description: 'People appear here after their first visit. Try a longer range.',
        }}
      />
    </div>
  );
}

export function UsersPage() {
  return (
    <AnalyticsPage icon={IconUsers} title="Users">
      {(project) => <Body projectId={project.id} />}
    </AnalyticsPage>
  );
}
