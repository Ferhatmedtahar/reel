import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../shared/api/client.ts';
import { Button } from '../../shared/ui/button.tsx';
import { InstallSnippet } from './install-snippet.tsx';

/** The command that sets a site up. The key is public; the address is where this dashboard is served. */
export function setupCommand(origin: string, publicKey: string): string {
  return `curl -fsSL ${origin}/setup.js | node - --key ${publicKey} --host ${origin} --yes`;
}

/** Has the project received its first event? Checked every 3 seconds until it has. */
export function useInstallStatus(projectId: string) {
  return useQuery({
    queryKey: ['install-status', projectId],
    queryFn: ({ signal }) =>
      api<{ lastEventAt: number | null }>(
        'GET',
        `/api/projects/${encodeURIComponent(projectId)}/status`,
        undefined,
        signal,
      ),
    refetchInterval: (query) => (query.state.data?.lastEventAt ? false : 3000),
  });
}

function Badge({ projectId }: { projectId: string }) {
  const status = useInstallStatus(projectId);
  const receiving = !!status.data?.lastEventAt;
  return (
    <span
      role="status"
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${receiving ? 'border-accent text-accent-ink' : 'text-muted'}`}
    >
      <span
        aria-hidden="true"
        className={`size-2 rounded-full ${receiving ? 'bg-accent' : 'animate-pulse bg-muted'}`}
      />
      {receiving ? 'Receiving events' : 'Waiting for events'}
    </span>
  );
}

/** Install in one command, with the manual snippets behind "Need to set up manually?". */
export function InstallPanel({ projectId, publicKey }: { projectId: string; publicKey: string }) {
  const [copied, setCopied] = useState(false);
  const command = setupCommand(window.location.origin, publicKey);
  return (
    <div className="flex flex-col gap-3 text-left">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-muted">
          Run this in your site's folder. It finds your framework, adds the script and asks before
          it changes a file. Needs Node 18 or newer.
        </p>
        <Badge projectId={projectId} />
      </div>
      <code className="block overflow-x-auto whitespace-pre rounded-lg border border-line bg-sunken px-3 py-2.5 font-mono text-xs">
        {command}
      </code>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted">
          Works with Next.js, React and Vue (Vite), Svelte, SvelteKit, Nuxt, Angular and plain HTML.
        </p>
        <Button
          className="h-8 shrink-0 text-xs"
          onClick={() => {
            void navigator.clipboard.writeText(command).then(() => setCopied(true));
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <details className="rounded-lg border border-line">
        <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
          Need to set up manually?
        </summary>
        <div className="px-3 pb-3">
          <InstallSnippet publicKey={publicKey} />
        </div>
      </details>
    </div>
  );
}
