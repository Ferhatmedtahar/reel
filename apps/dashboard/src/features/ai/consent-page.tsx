import { authorizeParamsSchema, type AuthorizeParams } from '@app/shared';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button } from '../../shared/ui/button.tsx';
import { Logo } from '../../shared/ui/logo.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { useConsentInfo, useDecide } from './api.ts';

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface px-4 py-10">
      <div className="flex w-full max-w-md flex-col gap-6 rounded-2xl border border-line bg-raised p-6">
        <Logo />
        {children}
      </div>
    </main>
  );
}

/**
 * `/authorize`: an AI tool asks to read data through MCP. The admin sees who is asking, where the browser
 * returns to, and picks the projects. Nothing is shared until "Allow".
 */
export function ConsentPage() {
  const [search] = useSearchParams();
  const params = useMemo<AuthorizeParams | null>(() => {
    const parsed = authorizeParamsSchema.safeParse(Object.fromEntries(search));
    return parsed.success ? parsed.data : null;
  }, [search]);
  const info = useConsentInfo(params);
  const decide = useDecide();
  const [picked, setPicked] = useState<Set<string> | null>(null);

  const serverError = search.get('error');
  if (serverError || !params) {
    return (
      <Frame>
        <StateView
          tone="error"
          title="This connection request cannot be used"
          description={
            search.get('error_description') ??
            'The link is incomplete. Start the connection again from your AI tool.'
          }
          action={
            <Link to="/ai" className="text-sm font-medium text-accent-ink hover:underline">
              Go to AI access
            </Link>
          }
        />
      </Frame>
    );
  }

  if (info.isPending) {
    return (
      <Frame>
        <div role="status" aria-label="Loading" className="flex flex-col gap-3">
          <div className="h-6 w-2/3 animate-pulse rounded bg-surface" />
          <div className="h-4 w-full animate-pulse rounded bg-surface" />
          <div className="h-24 w-full animate-pulse rounded bg-surface" />
        </div>
      </Frame>
    );
  }
  if (info.isError) {
    return (
      <Frame>
        <StateView
          tone="error"
          title="This connection request cannot be used"
          description={info.error.message}
        />
      </Frame>
    );
  }

  const c = info.data;
  const selected = picked ?? new Set(c.projects.map((p) => p.id));
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };

  return (
    <Frame>
      <div>
        <h1 className="text-lg font-semibold">Allow {c.clientName} to read your data?</h1>
        <p className="mt-1 text-xs text-muted">
          The app chose this name itself; it is not verified. Trust the address below instead.
        </p>
        <p className="mt-2 text-sm text-muted">
          It will be able to read sessions, errors, logs, failed requests, traces and reports of the
          projects you pick. It cannot change or delete anything. Data it reads is sent to that AI
          tool.
        </p>
        <p className="mt-2 text-sm text-muted">
          You will return to <span className="font-medium text-ink">{c.redirectHost}</span>. If you
          did not start this, choose Deny.
        </p>
      </div>

      {c.projects.length === 0 ? (
        <StateView
          title="No projects yet"
          description="Create a project first, then connect again."
        />
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Projects</legend>
          {c.projects.map((p) => (
            <label
              key={p.id}
              className="flex cursor-pointer items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-sm"
            >
              <input
                type="checkbox"
                className="size-4 accent-accent"
                checked={selected.has(p.id)}
                onChange={() => toggle(p.id)}
              />
              {p.name}
            </label>
          ))}
        </fieldset>
      )}

      {decide.isError ? (
        <p role="alert" className="text-sm text-accent-ink">
          {decide.error.message}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        <Button
          disabled={decide.isPending}
          onClick={() => decide.mutate({ params, projectIds: null })}
        >
          Deny
        </Button>
        <Button
          variant="primary"
          disabled={decide.isPending || selected.size === 0}
          onClick={() => decide.mutate({ params, projectIds: [...selected] })}
        >
          {decide.isPending ? 'Connecting…' : 'Allow'}
        </Button>
      </div>
    </Frame>
  );
}
