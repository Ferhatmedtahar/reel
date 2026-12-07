import { DEFAULT_PAGE_SIZE } from '@app/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { useState } from 'react';
import { DataList } from '../../shared/ui/data-list.tsx';
import { fetchDemoSessions, type DemoMode, type DemoSession } from './fake-api.ts';

const MODES: DemoMode[] = ['normal', 'loading', 'empty', 'error', 'idle'];
const fmtDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function SessionRow({ s }: { s: DemoSession }) {
  return (
    <div className="grid h-full grid-cols-[1fr_auto] items-center gap-4 px-4 hover:bg-raised md:grid-cols-[10rem_1fr_6rem_6rem_11rem]">
      <span className="truncate text-sm font-medium">{s.user}</span>
      <span className="hidden truncate font-mono text-sm text-muted md:block">{s.route}</span>
      <span className="hidden text-sm tabular-nums text-muted md:block">{s.durationSec}s</span>
      <span
        className={`text-sm tabular-nums ${s.errors ? 'font-medium text-accent-ink' : 'text-muted'}`}
      >
        {s.errors ? `${s.errors} errors` : 'no errors'}
      </span>
      {/* UTC on hover, viewer timezone shown (brief: UX rules). */}
      <time
        className="hidden text-sm text-muted md:block"
        dateTime={new Date(s.startedAt).toISOString()}
        title={new Date(s.startedAt).toISOString()}
      >
        {fmtDate.format(s.startedAt)}
      </time>
    </div>
  );
}

export function SessionsPage() {
  const [mode, setMode] = useState<DemoMode>('normal');

  const query = useInfiniteQuery({
    queryKey: ['demo-sessions', mode],
    queryFn: ({ pageParam, signal }) =>
      fetchDemoSessions({ cursor: pageParam, limit: DEFAULT_PAGE_SIZE }, mode, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: mode !== 'idle',
    retry: false,
  });

  return (
    <section className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-end justify-between gap-4 px-4 pb-4 pt-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Sessions</h1>
          <p className="mt-1 text-sm text-muted">Demo data. Real sessions arrive with the SDK.</p>
        </div>
        <div className="flex items-center gap-3">
          <span id="mode-label" className="text-sm text-muted">
            Demo state
          </span>
          <ToggleGroup
            aria-labelledby="mode-label"
            value={[mode]}
            onValueChange={(v) => {
              const next = v[0] as DemoMode | undefined;
              if (next) setMode(next);
            }}
            className="flex gap-1 rounded-lg bg-raised p-1"
          >
            {MODES.map((m) => (
              <Toggle
                key={m}
                value={m}
                className="h-7 rounded-md px-2.5 text-xs font-medium capitalize text-muted hover:text-ink data-[pressed]:bg-accent data-[pressed]:text-on-accent"
              >
                {m}
              </Toggle>
            ))}
          </ToggleGroup>
        </div>
      </header>
      <div className="min-h-0 flex-1">
        <DataList
          label="Sessions"
          query={query}
          getKey={(s: DemoSession) => s.id}
          renderRow={(s: DemoSession) => <SessionRow s={s} />}
          idle={{
            title: 'Pick a project to see its sessions',
            description: 'Nothing is loaded until a project is selected.',
          }}
          empty={{
            title: 'No sessions yet',
            description:
              'Add the script tag to your site. The first visit shows up here within seconds.',
          }}
        />
      </div>
    </section>
  );
}
