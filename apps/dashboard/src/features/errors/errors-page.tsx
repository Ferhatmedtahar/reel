import { IconAlertOctagon } from '@tabler/icons-react';
import type { Issue } from '@app/shared';
import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { useState } from 'react';
import { Link } from 'react-router';
import { formatNumber, formatRelative, isoUtc } from '../../shared/format.ts';
import { useScope } from '../../shared/state/scope.ts';
import { DataList } from '../../shared/ui/data-list.tsx';
import { AnalyticsPage } from '../scope/analytics-page.tsx';
import { useAlertChannels, useIssues, type StatusFilter } from './api.ts';

const FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'ignored', label: 'Ignored' },
  { id: 'all', label: 'All' },
];

const COLUMNS =
  'grid items-center gap-4 px-4 grid-cols-[1fr_4rem_6.5rem] md:grid-cols-[1fr_6rem_5rem_8rem]';

function IssueRow({ issue }: { issue: Issue }) {
  return (
    <Link
      to={`/errors/${encodeURIComponent(issue.id)}`}
      className={`${COLUMNS} h-full hover:bg-sunken`}
    >
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{issue.title}</span>
        <span className="block text-xs text-muted capitalize">{issue.status}</span>
      </span>
      <span className="hidden text-right text-sm tabular-nums md:block">
        {formatNumber(issue.usersAffected)}
      </span>
      <span className="text-right text-sm tabular-nums text-accent-ink">
        {formatNumber(issue.count)}
      </span>
      <time
        className="text-right text-sm text-muted"
        dateTime={isoUtc(issue.lastSeen)}
        title={isoUtc(issue.lastSeen)}
      >
        {formatRelative(issue.lastSeen)}
      </time>
    </Link>
  );
}

function Body({ projectId }: { projectId: string }) {
  const range = useScope((s) => s.range);
  const [status, setStatus] = useState<StatusFilter>('open');
  const query = useIssues(projectId, range, status);
  const channels = useAlertChannels();
  const noChannel = channels.data && !channels.data.webhook && !channels.data.telegram;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-3">
        <ToggleGroup
          aria-label="Issue status"
          value={[status]}
          onValueChange={(v) => {
            const next = v[0] as StatusFilter | undefined;
            if (next) setStatus(next);
          }}
          className="flex gap-1 rounded-lg border-2 border-line bg-raised p-1"
        >
          {FILTERS.map((f) => (
            <Toggle
              key={f.id}
              value={f.id}
              className="h-7 rounded-md px-2.5 text-xs font-medium text-muted hover:text-ink data-[pressed]:bg-accent data-[pressed]:text-on-accent"
            >
              {f.label}
            </Toggle>
          ))}
        </ToggleGroup>
        {noChannel ? (
          <p className="text-xs text-muted">
            No alert channel is set up. Set ALERT_WEBHOOK_URL or the Telegram variables on the
            server.
          </p>
        ) : null}
      </div>
      <div className={`${COLUMNS} h-8 shrink-0 text-xs font-medium text-muted`} aria-hidden="true">
        <span>Issue</span>
        <span className="hidden text-right md:block">Users</span>
        <span className="text-right">Count</span>
        <span className="text-right">Last seen</span>
      </div>
      <div className="min-h-0 flex-1">
        <DataList
          label="Issues"
          query={query}
          getKey={(i: Issue) => i.id}
          renderRow={(i: Issue) => <IssueRow issue={i} />}
          idle={{ title: 'Pick a project' }}
          empty={{
            title: status === 'open' ? 'No open issues' : 'Nothing here',
            description: 'Errors your visitors hit are grouped here, newest first.',
          }}
        />
      </div>
    </div>
  );
}

export function ErrorsPage() {
  return (
    <AnalyticsPage
      icon={IconAlertOctagon}
      title="Errors"
      description="Problems visitors ran into, grouped by cause."
    >
      {(project) => <Body projectId={project.id} />}
    </AnalyticsPage>
  );
}
