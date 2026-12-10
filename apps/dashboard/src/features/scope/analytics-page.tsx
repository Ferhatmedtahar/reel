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
      <header className="flex flex-wrap items-center justify-between gap-4 px-4 pb-4 pt-6">
        <div className="flex items-center gap-3">
          {IconCmp ? (
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-accent text-on-accent shadow-neo-sm">
              <IconCmp size={22} stroke={2} aria-hidden="true" />
            </span>
          ) : null}
          <h1 className="text-xl font-extrabold tracking-tight">{title}</h1>
        </div>
        <ScopeBar />
      </header>
      <div className="min-h-0 flex-1">
        <ProjectGate>{children}</ProjectGate>
      </div>
    </section>
  );
}
