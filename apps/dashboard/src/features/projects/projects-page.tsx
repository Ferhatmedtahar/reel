import type { Project } from '@app/shared';
import { DataList } from '../../shared/ui/data-list.tsx';
import { useProjects } from './api.ts';
import { NewProjectDialog } from './new-project-dialog.tsx';
import { ServerKeyDialog } from './server-key-dialog.tsx';

const fmtDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

function ProjectRow({ p }: { p: Project }) {
  return (
    <div className="grid h-full grid-cols-[1fr_auto_auto] items-center gap-4 px-4 hover:bg-raised md:grid-cols-[14rem_1fr_12rem_8rem_auto]">
      <span className="truncate text-sm font-medium">{p.name}</span>
      <code className="hidden truncate font-mono text-xs text-muted md:block">{p.publicKey}</code>
      {/* An empty allow-list means any site can send data. Say so (brief section 6). */}
      <span
        className={`hidden text-sm md:block ${p.allowedOrigins.length === 0 ? 'text-accent-ink' : 'text-muted'}`}
      >
        {p.allowedOrigins.length === 0
          ? 'Any origin allowed'
          : `${p.allowedOrigins.length} allowed`}
      </span>
      <time
        className="text-sm text-muted"
        dateTime={new Date(p.createdAt).toISOString()}
        title={new Date(p.createdAt).toISOString()}
      >
        {fmtDate.format(p.createdAt)}
      </time>
      <ServerKeyDialog project={p} />
    </div>
  );
}

export function ProjectsPage() {
  const query = useProjects();
  return (
    <section className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-end justify-between gap-4 px-4 pb-4 pt-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Projects</h1>
          <p className="mt-1 text-sm text-muted">
            Each project has its own keys, retention and data.
          </p>
        </div>
        <NewProjectDialog />
      </header>
      <div className="min-h-0 flex-1">
        <DataList
          label="Projects"
          query={query}
          getKey={(p: Project) => p.id}
          renderRow={(p: Project) => <ProjectRow p={p} />}
          idle={{ title: 'Not ready yet' }}
          empty={{
            title: 'No projects yet',
            description: 'Create one to get a key for the script tag.',
          }}
        />
      </div>
    </section>
  );
}
