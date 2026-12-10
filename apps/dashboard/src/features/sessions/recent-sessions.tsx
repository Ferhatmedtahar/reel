import { IconPlayerPlay } from '@tabler/icons-react';
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Range } from '../../shared/state/scope.ts';
import { DataTable } from '../../shared/ui/data-table.tsx';
import { Section } from '../../shared/ui/section.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { useAnonymize } from '../privacy/api.ts';
import { useRecentSessions } from './api.ts';
import { sessionColumns, sessionHref } from './session-columns.tsx';

/** Overview card: the five newest sessions, each one click from its replay. */
export function RecentSessions({ projectId, range }: { projectId: string; range: Range }) {
  const query = useRecentSessions(projectId, range, 5);
  const anonymize = useAnonymize();
  const navigate = useNavigate();
  // The table needs a stable columns array; it only changes when the anonymize preference does.
  const columns = useMemo(() => sessionColumns(anonymize), [anonymize]);
  return (
    <Section
      icon={IconPlayerPlay}
      title="Latest replays"
      action={
        <Link to="/sessions" className="text-sm font-semibold text-accent-ink hover:underline">
          All sessions
        </Link>
      }
    >
      {query.isPending ? (
        <div
          role="status"
          aria-label="Loading sessions"
          className="h-48 animate-pulse rounded-xl border-2 border-line/30 bg-sunken"
        />
      ) : query.isError ? (
        <StateView tone="error" title="Could not load sessions" description={query.error.message} />
      ) : query.data.items.length === 0 ? (
        <StateView
          title="No sessions in this range"
          description="Try a longer range, or check the install snippet."
        />
      ) : (
        <DataTable
          label="Latest sessions"
          data={query.data.items}
          columns={columns}
          getRowId={(s) => s.id}
          mobileHidden={['preview', 'duration', 'errors']}
          onRowClick={(r) => void navigate(sessionHref(r.id))}
        />
      )}
    </Section>
  );
}
