import { IconUsers } from '@tabler/icons-react';
import type { UserSummary } from '@app/shared';
import { Link } from 'react-router';
import { formatNumber, formatRelative, isoUtc, personName } from '../../shared/format.ts';
import { useScope } from '../../shared/state/scope.ts';
import { DataList } from '../../shared/ui/data-list.tsx';
import { AnalyticsPage } from '../scope/analytics-page.tsx';
import { useUsers } from './api.ts';
import { useAnonymize } from '../privacy/api.ts';

const COLUMNS =
  'grid items-center gap-4 px-4 grid-cols-[1fr_4.5rem_6.5rem] md:grid-cols-[1fr_5rem_5rem_5rem_8rem]';

function UserRow({ u }: { u: UserSummary }) {
  const anonymize = useAnonymize();
  return (
    <Link to={`/users/${encodeURIComponent(u.id)}`} className={`${COLUMNS} h-full hover:bg-sunken`}>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{personName(u, anonymize)}</span>
        <span className="block truncate text-xs text-muted">
          {u.userId ? 'Identified' : 'Anonymous'}
        </span>
      </span>
      <span className="hidden text-right text-sm tabular-nums md:block">
        {formatNumber(u.sessions)}
      </span>
      <span className="text-right text-sm tabular-nums">{formatNumber(u.pageviews)}</span>
      <span
        className={`hidden text-right text-sm tabular-nums md:block ${u.errors > 0 ? 'text-accent-ink' : 'text-muted'}`}
      >
        {formatNumber(u.errors)}
      </span>
      <time
        className="text-right text-sm text-muted"
        dateTime={isoUtc(u.lastSeen)}
        title={isoUtc(u.lastSeen)}
      >
        {formatRelative(u.lastSeen)}
      </time>
    </Link>
  );
}

function Body({ projectId }: { projectId: string }) {
  const range = useScope((s) => s.range);
  const query = useUsers(projectId, range);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={`${COLUMNS} h-8 shrink-0 text-xs font-medium text-muted`} aria-hidden="true">
        <span>Person</span>
        <span className="hidden text-right md:block">Sessions</span>
        <span className="text-right">Pageviews</span>
        <span className="hidden text-right md:block">Errors</span>
        <span className="text-right">Last seen</span>
      </div>
      <div className="min-h-0 flex-1">
        <DataList
          label="Users"
          query={query}
          getKey={(u: UserSummary) => u.id}
          renderRow={(u: UserSummary) => <UserRow u={u} />}
          idle={{ title: 'Pick a project' }}
          empty={{
            title: 'No users in this range',
            description: 'People appear here after their first visit. Try a longer range.',
          }}
        />
      </div>
    </div>
  );
}

export function UsersPage() {
  return (
    <AnalyticsPage icon={IconUsers} title="Users" description="People who visited, newest first.">
      {(project) => <Body projectId={project.id} />}
    </AnalyticsPage>
  );
}
