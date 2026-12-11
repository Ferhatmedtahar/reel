import type { Project } from '@app/shared';
import type { Icon } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { ProjectGate } from './project-gate.tsx';
import { ScopeBar } from './scope-bar.tsx';

interface Props {
  title: string;
  icon?: Icon;
  children: (project: Project) => ReactNode;
}

/** The frame every analytics page shares: title, project switcher, date range, then the page. */
export function AnalyticsPage({ title, icon: IconCmp, children }: Props) {
  return (
    <section className="flex h-full min-h-0 flex-col">
      <header className="flex flex-col gap-4 px-4 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {IconCmp ? (
              <IconCmp size={20} stroke={1.75} aria-hidden="true" className="text-muted" />
            ) : null}
            <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          </div>
          <ScopeBar />
        </div>
      </header>
      <div className="h-4 shrink-0" />
      <div className="min-h-0 flex-1">
        <ProjectGate>{children}</ProjectGate>
      </div>
    </section>
  );
}
