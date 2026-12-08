import type { AuditEntry, Project } from '@app/shared';
import { useState, type ReactNode } from 'react';
import { formatDateTime, formatRelative, isoUtc } from '../../shared/format.ts';
import { Button } from '../../shared/ui/button.tsx';
import { DataList } from '../../shared/ui/data-list.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { useProjects } from '../projects/api.ts';
import { useAudit, useClients, useDisconnectClient, useRevokeToken, useTokens } from './api.ts';
import { TokenDialog } from './token-dialog.tsx';

function Section({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-raised p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-muted">{description}</p>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function CopyBlock({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted">{label}</span>
      <div className="flex items-start gap-2">
        <code className="min-w-0 flex-1 overflow-x-auto whitespace-pre rounded-lg bg-surface px-3 py-2 font-mono text-xs">
          {text}
        </code>
        <Button
          className="h-8 text-xs"
          onClick={() => {
            void navigator.clipboard.writeText(text).then(() => setCopied(true));
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-2">
      {[0, 1].map((i) => (
        <div key={i} className="h-12 animate-pulse rounded-lg bg-surface" />
      ))}
    </div>
  );
}

function Row({ children }: { children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface px-3 py-2.5">
      {children}
    </li>
  );
}

function Tokens({ projects }: { projects: Project[] }) {
  const tokens = useTokens();
  const revoke = useRevokeToken();
  const names = new Map(projects.map((p) => [p.id, p.name]));
  return (
    <Section
      title="Personal tokens"
      description="For tools that cannot sign in. Read-only, limited to the projects you pick."
      action={<TokenDialog projects={projects} />}
    >
      {tokens.isPending ? (
        <ListSkeleton />
      ) : tokens.isError ? (
        <StateView
          tone="error"
          title="Could not load tokens"
          description={tokens.error.message}
          action={<Button onClick={() => void tokens.refetch()}>Try again</Button>}
        />
      ) : tokens.data.items.length === 0 ? (
        <p className="text-sm text-muted">No personal tokens.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {tokens.data.items.map((t) => (
            <Row key={t.id}>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{t.name}</p>
                <p className="truncate text-xs text-muted">
                  {t.projectIds.map((id) => names.get(id) ?? 'deleted project').join(', ')} ·
                  expires {formatDateTime(t.expiresAt)} ·{' '}
                  {t.lastUsedAt ? `used ${formatRelative(t.lastUsedAt)}` : 'never used'}
                </p>
              </div>
              <Button
                className="h-8 text-xs"
                disabled={revoke.isPending}
                onClick={() => revoke.mutate(t.id)}
                aria-label={`Revoke ${t.name}`}
              >
                Revoke
              </Button>
            </Row>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Clients() {
  const clients = useClients();
  const disconnect = useDisconnectClient();
  return (
    <Section
      title="Connected apps"
      description="AI tools that signed in with OAuth. Disconnecting ends their access at once."
    >
      {clients.isPending ? (
        <ListSkeleton />
      ) : clients.isError ? (
        <StateView
          tone="error"
          title="Could not load connected apps"
          description={clients.error.message}
          action={<Button onClick={() => void clients.refetch()}>Try again</Button>}
        />
      ) : clients.data.items.length === 0 ? (
        <p className="text-sm text-muted">No app has connected yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {clients.data.items.map((c) => (
            <Row key={c.id}>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{c.name}</p>
                <p className="truncate text-xs text-muted">
                  {c.activeGrants > 0 ? 'Connected' : 'Not connected'} ·{' '}
                  {c.lastUsedAt
                    ? `last sign-in ${formatRelative(c.lastUsedAt)}`
                    : 'never signed in'}
                </p>
              </div>
              {c.activeGrants > 0 ? (
                <Button
                  className="h-8 text-xs"
                  disabled={disconnect.isPending}
                  onClick={() => disconnect.mutate(c.id)}
                  aria-label={`Disconnect ${c.name}`}
                >
                  Disconnect
                </Button>
              ) : null}
            </Row>
          ))}
        </ul>
      )}
    </Section>
  );
}

const AUDIT_COLUMNS =
  'grid items-center gap-4 px-4 grid-cols-[1fr_auto] md:grid-cols-[11rem_10rem_12rem_1fr_5rem]';

function AuditRow({ e }: { e: AuditEntry }) {
  return (
    <div className={`${AUDIT_COLUMNS} h-full hover:bg-surface`}>
      <time className="hidden text-sm md:block" dateTime={isoUtc(e.ts)} title={isoUtc(e.ts)}>
        {formatDateTime(e.ts)}
      </time>
      <span className="hidden truncate text-sm md:block">{e.actor}</span>
      <span className="truncate font-mono text-xs">{e.tool}</span>
      <span className="hidden truncate font-mono text-xs text-muted md:block" title={e.args}>
        {e.args}
      </span>
      <span
        className={`text-right text-xs font-medium ${e.result === 'ok' ? 'text-muted' : 'text-accent-ink'}`}
      >
        {e.result === 'ok' ? 'OK' : e.result === 'denied' ? 'Denied' : 'Error'}
      </span>
    </div>
  );
}

/** `/ai`: how to connect an AI tool, who has access, and what they read. */
export function AiPage() {
  const projects = useProjects();
  const list = projects.data?.pages.flatMap((p) => p.items) ?? [];
  const audit = useAudit();
  const url = `${window.location.origin}/mcp`;

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-auto px-4 pb-6 pt-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">AI access</h1>
        <p className="mt-1 text-sm text-muted">
          Let AI agents read sessions, errors, logs and traces through MCP. Read-only, signed in,
          and every call is logged below.
        </p>
      </header>

      <Section
        title="Connect"
        description="Add this server to your AI tool. It opens a browser window to sign in here and pick projects."
      >
        <CopyBlock label="MCP server URL" text={url} />
        <CopyBlock label="Claude Code" text={`claude mcp add --transport http replay ${url}`} />
        <CopyBlock
          label="Other clients (JSON config)"
          text={JSON.stringify({ mcpServers: { replay: { type: 'http', url } } }, null, 2)}
        />
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Clients />
        <Tokens projects={list} />
      </div>

      <section className="flex min-h-96 flex-col rounded-2xl bg-raised">
        <header className="px-5 pb-3 pt-5">
          <h2 className="text-base font-semibold">Activity</h2>
          <p className="mt-1 text-sm text-muted">Every tool call, newest first. Kept 90 days.</p>
        </header>
        <div className="min-h-80 flex-1">
          <DataList
            label="AI activity"
            query={audit}
            getKey={(e: AuditEntry) => e.id}
            renderRow={(e: AuditEntry) => <AuditRow e={e} />}
            rowHeight={48}
            idle={{ title: 'Not ready yet' }}
            empty={{
              title: 'No activity yet',
              description: 'Calls from connected AI tools show up here.',
            }}
          />
        </div>
      </section>
    </div>
  );
}
