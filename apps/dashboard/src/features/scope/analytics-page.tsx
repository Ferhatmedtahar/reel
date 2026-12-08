import type { Project } from '@app/shared';
import type { ReactNode } from 'react';
import { ProjectGate } from './project-gate.tsx';
import { ScopeBar } from './scope-bar.tsx';

interface Props {
  title: string;
  description: string;
  children: (project: Project) => ReactNode;
}

/** The frame every analytics page shares: title, project switcher, date range, then the page. */
export function AnalyticsPage({ title, description, children }: Props) {
  return (
    <section className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-end justify-between gap-4 px-4 pb-4 pt-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-muted">{description}</p>
        </div>
        <ScopeBar />
      </header>
      <div className="min-h-0 flex-1">
        <ProjectGate>{children}</ProjectGate>
      </div>
    </section>
  );
}
