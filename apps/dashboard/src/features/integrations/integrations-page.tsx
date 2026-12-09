import { IconPlugConnected } from '@tabler/icons-react';
import { PageHeader } from '../../shared/ui/page-header.tsx';
import type { IntegrationsStatus, OtlpStatus } from '@app/shared';
import { Link } from 'react-router';
import { formatNumber, formatRelative } from '../../shared/format.ts';
import { Button } from '../../shared/ui/button.tsx';
import { CopyBlock } from '../../shared/ui/copy-block.tsx';
import { Section } from '../../shared/ui/section.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { useIntegrations } from './api.ts';

type Tone = 'on' | 'off' | 'failing';

function Badge({ tone, children }: { tone: Tone; children: string }) {
  const style =
    tone === 'on'
      ? 'bg-surface text-ink'
      : tone === 'failing'
        ? 'bg-surface text-accent-ink'
        : 'text-muted';
  return <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${style}`}>{children}</span>;
}

/** Failing when the most recent push attempt failed. */
const otlpTone = (o: OtlpStatus): Tone =>
  !o.enabled
    ? 'off'
    : o.lastErrorAt && (!o.lastSuccessAt || o.lastErrorAt > o.lastSuccessAt)
      ? 'failing'
      : 'on';

function Overview({ s }: { s: IntegrationsStatus }) {
  const otlp = otlpTone(s.otlp);
  const tiles: { name: string; tone: Tone; label: string; detail: string }[] = [
    {
      name: 'Prometheus',
      tone: s.metrics.enabled ? 'on' : 'off',
      label: s.metrics.enabled ? 'On' : 'Off',
      detail: s.metrics.enabled ? '/metrics is open to your scraper' : 'METRICS_TOKEN is not set',
    },
    {
      name: 'OpenTelemetry push',
      tone: otlp,
      label: otlp === 'failing' ? 'Failing' : otlp === 'on' ? 'On' : 'Off',
      detail: s.otlp.enabled ? `To ${s.otlp.endpoint}` : 'No endpoint set',
    },
    { name: 'Logs', tone: 'on', label: 'On', detail: 'JSON lines on stdout' },
    {
      name: 'MCP for AI agents',
      tone: s.mcp.enabled ? 'on' : 'off',
      label: s.mcp.enabled ? 'On' : 'Off',
      detail: s.mcp.enabled ? 'Read-only, signed in' : 'MCP_ENABLED is false',
    },
  ];
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {tiles.map((t) => (
        <li
          key={t.name}
          className="flex flex-col gap-2 rounded-2xl border-2 border-line bg-raised shadow-neo p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">{t.name}</span>
            <Badge tone={t.tone}>{t.label}</Badge>
          </div>
          <span className="truncate text-xs text-muted" title={t.detail}>
            {t.detail}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Prometheus({ s }: { s: IntegrationsStatus }) {
  const url = new URL(s.metrics.url);
  const scrape = [
    'scrape_configs:',
    `  - job_name: ${s.serviceName}`,
    `    scheme: ${url.protocol.replace(':', '')}`,
    `    metrics_path: ${url.pathname}`,
    '    authorization:',
    '      credentials: <METRICS_TOKEN>',
    '    static_configs:',
    `      - targets: ['${url.host}']`,
  ].join('\n');
  return (
    <Section
      title="Prometheus"
      description="Requests, latency, ingest volume, errors, failed requests, storage and process health, in the Prometheus text format."
    >
      {s.metrics.enabled ? (
        <CopyBlock label="prometheus.yml" text={scrape} />
      ) : (
        <>
          <p className="text-sm text-muted">
            Off. Set a token of 16 characters or more in the environment and restart. Until then{' '}
            <code className="font-mono text-xs">/metrics</code> answers 404.
          </p>
          <CopyBlock label="Environment" text="METRICS_TOKEN=<a long random string>" />
        </>
      )}
    </Section>
  );
}

function Otlp({ s }: { s: IntegrationsStatus }) {
  const o = s.otlp;
  const env = [
    'OTEL_EXPORTER_OTLP_ENDPOINT=http://alloy:4318',
    'OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic%20<base64 user:token>',
    `OTEL_SERVICE_NAME=${s.serviceName}`,
    'OTLP_SIGNALS=logs,metrics',
    'OTLP_INCLUDE_USER_ID=false',
  ].join('\n');
  return (
    <Section
      title="OpenTelemetry push"
      description="Sends errors, failed requests and console and server logs as log records, and every metric once a minute, over OTLP/HTTP. Works with Grafana Alloy, Grafana Cloud, the OpenTelemetry Collector and most vendors."
    >
      {o.enabled ? (
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {[
            ['Signals', o.signals.join(', ')],
            ['Sent', formatNumber(o.sent)],
            ['Waiting', formatNumber(o.queued)],
            ['Dropped', formatNumber(o.dropped)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg bg-surface px-3 py-2">
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="font-medium tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-muted">
          Off. Nothing leaves this server until an endpoint is set.
        </p>
      )}
      {o.enabled ? (
        <p className="text-sm text-muted">
          {o.lastSuccessAt
            ? `Last delivered ${formatRelative(o.lastSuccessAt)}.`
            : 'Nothing delivered yet.'}
          {o.lastError && o.lastErrorAt ? (
            <span className="text-accent-ink">
              {' '}
              Last failure {formatRelative(o.lastErrorAt)}: {o.lastError}
            </span>
          ) : null}
        </p>
      ) : null}
      <CopyBlock label="Environment (restart to apply)" text={env} />
      <p className="text-xs text-muted">
        Exported records name sessions, not people. User ids are added only with{' '}
        <code className="font-mono">OTLP_INCLUDE_USER_ID=true</code>.
      </p>
    </Section>
  );
}

function Logs({ s }: { s: IntegrationsStatus }) {
  return (
    <Section
      title="Logs for Loki"
      description="One JSON line per request on stdout, with the route, status, duration and the trace id from the browser SDK. Any log shipper can collect it from the container."
    >
      <CopyBlock
        label="LogQL: failing requests"
        text={`{container="${s.serviceName}"} | json | status >= 500`}
      />
      <CopyBlock
        label="LogQL: one trace"
        text={`{container="${s.serviceName}"} | json | trace_id="<trace id>"`}
      />
    </Section>
  );
}

function Grafana() {
  return (
    <Section
      title="Grafana"
      description="A ready dashboard and a local Prometheus, Loki, Alloy and Grafana stack live in the repository, under examples/observability."
    >
      <CopyBlock label="Try it locally" text="cd examples/observability && docker compose up -d" />
    </Section>
  );
}

/** `/integrations`: what this app exposes to the monitoring tools you already run, and how to wire them. */
export function IntegrationsPage() {
  const status = useIntegrations();
  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-auto px-4 pb-6 pt-6">
      <PageHeader
        icon={IconPlugConnected}
        title="Integrations"
        description="Everything stays viewable here. These send the same data, and this app's own health, to the tools you already use. Settings live in environment variables."
      />
      {status.isPending ? (
        <div
          role="status"
          aria-label="Loading"
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-2xl bg-raised" />
          ))}
        </div>
      ) : status.isError ? (
        <StateView
          tone="error"
          title="Could not load integrations"
          description={status.error.message}
          action={<Button onClick={() => void status.refetch()}>Try again</Button>}
        />
      ) : (
        <>
          <Overview s={status.data} />
          <div className="grid gap-4 xl:grid-cols-2">
            <Prometheus s={status.data} />
            <Otlp s={status.data} />
            <Logs s={status.data} />
            <Grafana />
          </div>
          {status.data.mcp.enabled ? (
            <p className="text-sm text-muted">
              AI agents connect on the{' '}
              <Link to="/ai" className="font-medium text-ink underline underline-offset-2">
                AI access
              </Link>{' '}
              page.
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
