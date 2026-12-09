import { Switch } from '@base-ui/react/switch';
import { IconBell } from '@tabler/icons-react';
import {
  ALERT_TYPES,
  type AlertChannel,
  type AlertDelivery,
  type AlertRule,
  type AlertType,
  type Project,
} from '@app/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { formatDateTime } from '../../shared/format.ts';
import { Button } from '../../shared/ui/button.tsx';
import { Section } from '../../shared/ui/section.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { AnalyticsPage } from '../scope/analytics-page.tsx';
import {
  useAlertChannels,
  useAlertRules,
  useDeliveries,
  useTestAlert,
  useUpdateRule,
} from './api.ts';

const TYPE_INFO: Record<AlertType, { title: string; description: string }> = {
  new_issue: { title: 'New issue', description: 'An error shows up for the first time.' },
  regression: { title: 'Regression', description: 'An issue you resolved comes back.' },
  spike: { title: 'Spike', description: 'One issue repeats many times in a short window.' },
  failing_requests: {
    title: 'Failing requests',
    description: 'Too many browser requests fail within a window.',
  },
};

const FIELDS: Record<AlertType, { key: string; label: string; unit: string }[]> = {
  new_issue: [{ key: 'cooldownMinutes', label: 'Quiet for', unit: 'min after an alert' }],
  regression: [{ key: 'cooldownMinutes', label: 'Quiet for', unit: 'min after an alert' }],
  spike: [
    { key: 'threshold', label: 'At least', unit: 'occurrences' },
    { key: 'windowMinutes', label: 'within', unit: 'min' },
    { key: 'cooldownMinutes', label: 'Quiet for', unit: 'min after an alert' },
  ],
  failing_requests: [
    { key: 'minRequests', label: 'At least', unit: 'requests' },
    { key: 'failurePercent', label: 'with', unit: '% failing' },
    { key: 'windowMinutes', label: 'within', unit: 'min' },
    { key: 'cooldownMinutes', label: 'Quiet for', unit: 'min after an alert' },
  ],
};

const CHANNEL_LABEL: Record<AlertChannel, string> = { webhook: 'Webhook', telegram: 'Telegram' };

function ChannelStatus() {
  const channels = useAlertChannels();
  const test = useTestAlert();
  const [tested, setTested] = useState<AlertChannel | null>(null);
  if (channels.isPending)
    return (
      <div
        className="h-16 animate-pulse rounded-lg bg-surface"
        role="status"
        aria-label="Loading channels"
      />
    );
  if (channels.isError) {
    return (
      <StateView
        tone="error"
        title="Could not load channels"
        description={channels.error.message}
        action={<Button onClick={() => void channels.refetch()}>Try again</Button>}
      />
    );
  }
  const on = (Object.keys(CHANNEL_LABEL) as AlertChannel[]).filter((c) => channels.data[c]);
  return (
    <div className="flex flex-col gap-3">
      <ul className="grid gap-3 sm:grid-cols-2">
        {(Object.keys(CHANNEL_LABEL) as AlertChannel[]).map((c) => (
          <li
            key={c}
            className="flex items-center justify-between gap-3 rounded-lg bg-surface px-3 py-2.5"
          >
            <div>
              <p className="text-sm font-medium">{CHANNEL_LABEL[c]}</p>
              <p className="text-xs text-muted">{channels.data[c] ? 'Ready' : 'Not set up'}</p>
            </div>
            {channels.data[c] ? (
              <Button
                disabled={test.isPending}
                onClick={() => {
                  setTested(c);
                  test.mutate(c);
                }}
              >
                {test.isPending && tested === c ? 'Sending…' : 'Send test'}
              </Button>
            ) : (
              <Link to="/settings" className="text-sm font-semibold underline">
                Set up
              </Link>
            )}
          </li>
        ))}
      </ul>
      {on.length === 0 ? (
        <p className="text-sm text-muted">
          No channel is set up, so alerts are checked but nothing is sent.
        </p>
      ) : null}
      {tested && test.isSuccess ? (
        <p role="status" className="text-sm">
          Test sent to {CHANNEL_LABEL[tested]}. Check it arrived.
        </p>
      ) : null}
      {tested && test.isError ? (
        <p role="alert" className="text-sm text-accent-ink">
          {test.error.message}
        </p>
      ) : null}
    </div>
  );
}

function RuleRow({ rule, projectId }: { rule: AlertRule; projectId: string }) {
  const update = useUpdateRule(projectId);
  const fields = FIELDS[rule.type];
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, String(rule.config[f.key] ?? '')])),
  );
  const parsed = fields.map((f) => {
    const raw = draft[f.key] ?? '';
    const n = Number(raw);
    return { key: f.key, ok: raw.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 100_000, n };
  });
  const valid = parsed.every((p) => p.ok);
  const dirty = fields.some((f) => String(rule.config[f.key] ?? '') !== (draft[f.key] ?? ''));

  return (
    <li className="flex flex-col gap-3 rounded-lg bg-surface px-3 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">{CHANNEL_LABEL[rule.channel]}</span>
        <Switch.Root
          aria-label={`${TYPE_INFO[rule.type].title} to ${CHANNEL_LABEL[rule.channel]}`}
          checked={rule.enabled}
          disabled={update.isPending}
          onCheckedChange={(enabled) => update.mutate({ id: rule.id, body: { enabled } })}
          className="relative h-6 w-11 rounded-full border-2 border-line bg-sunken data-[checked]:bg-accent"
        >
          <Switch.Thumb className="block size-4 translate-x-0.5 rounded-full border-2 border-line bg-raised transition-transform data-[checked]:translate-x-5" />
        </Switch.Root>
      </div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid || !dirty) return;
          update.mutate({
            id: rule.id,
            body: { config: Object.fromEntries(parsed.map((p) => [p.key, p.n])) },
          });
        }}
      >
        {fields.map((f) => {
          const p = parsed.find((x) => x.key === f.key)!;
          return (
            <label key={f.key} className="flex flex-col gap-1 text-xs text-muted">
              {f.label} ({f.unit})
              <input
                inputMode="numeric"
                value={draft[f.key] ?? ''}
                aria-invalid={!p.ok}
                onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                className="h-9 w-24 rounded-lg border-2 border-line bg-raised px-2 text-sm text-ink aria-[invalid=true]:border-accent"
              />
            </label>
          );
        })}
        <Button type="submit" disabled={!valid || !dirty || update.isPending}>
          {update.isPending ? 'Saving…' : 'Save'}
        </Button>
      </form>
      {!valid ? (
        <p className="text-xs text-accent-ink">Use whole numbers from 0 to 100000.</p>
      ) : null}
      {update.isError ? (
        <p role="alert" className="text-xs text-accent-ink">
          {update.error.message}
        </p>
      ) : null}
    </li>
  );
}

function Rules({ project }: { project: Project }) {
  const rules = useAlertRules(project.id);
  if (rules.isPending)
    return (
      <div
        className="h-40 animate-pulse rounded-2xl bg-raised"
        role="status"
        aria-label="Loading rules"
      />
    );
  if (rules.isError) {
    return (
      <StateView
        tone="error"
        title="Could not load alert rules"
        description={rules.error.message}
        action={<Button onClick={() => void rules.refetch()}>Try again</Button>}
      />
    );
  }
  return (
    <>
      {ALERT_TYPES.map((type) => {
        const items = rules.data.items.filter((r) => r.type === type);
        return (
          <Section
            key={type}
            title={TYPE_INFO[type].title}
            description={TYPE_INFO[type].description}
          >
            <ul className="flex flex-col gap-2">
              {items.map((r) => (
                <RuleRow
                  key={`${r.id}:${JSON.stringify(r.config)}`}
                  rule={r}
                  projectId={project.id}
                />
              ))}
            </ul>
          </Section>
        );
      })}
    </>
  );
}

const STATUS_LABEL: Record<AlertDelivery['status'], string> = {
  sent: 'Sent',
  pending: 'Retrying',
  failed: 'Failed',
  rate_limited: 'Held back',
};

function Deliveries({ project }: { project: Project }) {
  const d = useDeliveries(project.id);
  return (
    <Section title="Recent alerts" description="The last 20 alerts, newest first.">
      {d.isPending ? (
        <div
          className="h-24 animate-pulse rounded-lg bg-surface"
          role="status"
          aria-label="Loading alerts"
        />
      ) : d.isError ? (
        <StateView
          tone="error"
          title="Could not load alerts"
          description={d.error.message}
          action={<Button onClick={() => void d.refetch()}>Try again</Button>}
        />
      ) : d.data.items.length === 0 ? (
        <p className="text-sm text-muted">No alerts yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {d.data.items.map((x) => (
            <li
              key={x.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2 text-sm"
            >
              <span>
                {TYPE_INFO[x.type].title} · {CHANNEL_LABEL[x.channel]}
                {x.issueId ? (
                  <>
                    {' · '}
                    <Link to={`/errors/${x.issueId}`} className="underline">
                      issue
                    </Link>
                  </>
                ) : null}
              </span>
              <span className="text-xs text-muted">
                {STATUS_LABEL[x.status]}
                {x.attempts > 1 ? ` after ${x.attempts} tries` : ''} · {formatDateTime(x.sentAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function AlertsPage() {
  return (
    <AnalyticsPage
      title="Alerts"
      description="Get told when errors appear, repeat or requests start failing."
      icon={IconBell}
    >
      {(project) => (
        <div className="flex h-full flex-col gap-4 overflow-auto px-4 pb-8">
          <Section title="Channels" description="Where alerts go. Set channels up in Settings.">
            <ChannelStatus />
          </Section>
          <Rules project={project} />
          <Deliveries project={project} />
        </div>
      )}
    </AnalyticsPage>
  );
}
