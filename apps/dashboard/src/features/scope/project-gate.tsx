import type { Project } from '@app/shared';
import { useMemo, type ReactNode } from 'react';
import { Navigate } from 'react-router';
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
 * no projects yet (redirects to /onboarding). If the remembered project no longer exists, the first one is used.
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
    // Loaded, and the first page is empty: no projects at all. Send first-run users to the setup guide.
    return <Navigate to="/onboarding" replace />;
  }
  return <>{children(project)}</>;
}
