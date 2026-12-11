import { IconPlayerPlay } from '@tabler/icons-react';
import { SESSION_FLAGS } from '@app/shared';
import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { FLAG_LABELS } from '../../shared/format.ts';
import { useScope } from '../../shared/state/scope.ts';
import { InfiniteTable } from '../../shared/ui/infinite-table.tsx';
import { Select } from '../../shared/ui/select.tsx';
import { useAnonymize } from '../privacy/api.ts';
import { AnalyticsPage } from '../scope/analytics-page.tsx';
import { useSessions, type FlagFilter, type SessionFilter } from './api.ts';
import { sessionColumns, sessionHref } from './session-columns.tsx';

const FILTERS: { id: SessionFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'errors', label: 'With errors' },
  { id: 'replay', label: 'With recording' },
];

const FLAG_OPTIONS: { value: FlagFilter; label: string }[] = [
  { value: '', label: 'Any' },
  ...SESSION_FLAGS.map((f) => ({ value: f, label: FLAG_LABELS[f] ?? f })),
];

function Body({ projectId }: { projectId: string }) {
  const range = useScope((s) => s.range);
  const [filter, setFilter] = useState<SessionFilter>('all');
  const [flag, setFlag] = useState<FlagFilter>('');
  const query = useSessions(projectId, range, filter, flag);
  const anonymize = useAnonymize();
  const navigate = useNavigate();
  const columns = useMemo(() => sessionColumns(anonymize), [anonymize]);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-3 px-4 pb-3">
        <ToggleGroup
          aria-label="Session filter"
          value={[filter]}
          onValueChange={(v) => {
            const next = v[0] as SessionFilter | undefined;
            if (next) setFilter(next);
          }}
          className="flex w-fit gap-1 rounded-lg border border-line bg-raised p-1"
        >
          {FILTERS.map((f) => (
            <Toggle
              key={f.id}
              value={f.id}
              className="h-7 rounded-md px-2.5 text-xs font-medium text-muted hover:text-ink data-[pressed]:bg-raised data-[pressed]:text-accent-ink data-[pressed]:shadow-[0_0_0_1px_var(--line-strong)]"
            >
              {f.label}
            </Toggle>
          ))}
        </ToggleGroup>
        <div className="flex items-center gap-2 text-sm text-muted">
          <span aria-hidden="true">Pattern</span>
          <Select label="Pattern" value={flag} options={FLAG_OPTIONS} onValueChange={setFlag} />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8">
        <InfiniteTable
          label="Sessions"
          query={query}
          columns={columns}
          getRowId={(s) => s.id}
          mobileHidden={['preview', 'duration']}
          onRowClick={(s) => void navigate(sessionHref(s.id))}
          idle={{ title: 'Pick a project' }}
          empty={{
            title: filter === 'all' ? 'No sessions yet' : 'No sessions match',
            description:
              filter === 'all'
                ? 'Visits appear here once the install snippet runs on your site.'
                : 'Try another filter or a longer time range.',
          }}
        />
      </div>
    </div>
  );
}

export function SessionsPage() {
  return (
    <AnalyticsPage icon={IconPlayerPlay} title="Sessions">
      {(project) => <Body projectId={project.id} />}
    </AnalyticsPage>
  );
}
