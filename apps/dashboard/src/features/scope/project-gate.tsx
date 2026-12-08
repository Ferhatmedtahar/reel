import type { Project } from '@app/shared';
import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useScope } from '../../shared/state/scope.ts';
import { Button } from '../../shared/ui/button.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { useProjects } from '../projects/api.ts';

/** All projects loaded so far (the switcher and the pages share one cache entry). */
export function useProjectList() {
  const query = useProjects();
  const list = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  return { query, list };
}

/**
 * Hands the selected project to its children, or shows why there is none: loading, failed to load, or
 * no projects yet. If the remembered project no longer exists, the first one is used.
 */
export function ProjectGate({ children }: { children: (project: Project) => ReactNode }) {
  const { query, list } = useProjectList();
  const projectId = useScope((s) => s.projectId);

  if (query.isPending) {
    return (
      <div role="status" aria-busy="true" aria-label="Loading projects" className="px-4">
        <div className="h-24 animate-pulse rounded-xl bg-raised" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <StateView
        tone="error"
        title="Could not load your projects"
        description={query.error.message}
        action={
          <Button variant="primary" onClick={() => void query.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  const project = list.find((p) => p.id === projectId) ?? list[0];
  if (!project) {
    return (
      <StateView
        title="Create a project first"
        description="A project gives you the key for the script tag."
        action={
          <Link
            to="/projects"
            className="inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-sm font-medium text-on-accent"
          >
            Go to projects
          </Link>
        }
      />
    );
  }
  return <>{children(project)}</>;
}
