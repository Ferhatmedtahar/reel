import { Switch } from '@base-ui/react/switch';
import { IconBell, IconDatabase, IconFilter, IconSettings } from '@tabler/icons-react';
import type { SettingGroup, SettingKey, SettingView } from '@app/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button } from '../../shared/ui/button.tsx';
import { PageHeader } from '../../shared/ui/page-header.tsx';
import { Section } from '../../shared/ui/section.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { useSaveSetting, useSettings } from './api.ts';

const COPY: Record<SettingKey, { label: string; hint: string; placeholder?: string }> = {
  alertWebhookUrl: {
    label: 'Webhook URL',
    hint: 'Alerts are sent here as JSON. Stored encrypted and never shown again.',
    placeholder: 'https://hooks.example.com/…',
  },
  telegramBotToken: {
    label: 'Telegram bot token',
    hint: 'From @BotFather. Stored encrypted and never shown again.',
    placeholder: '123456789:AA…',
  },
  telegramChatId: {
    label: 'Telegram chat id',
    hint: 'A number like -1001234567890, or @yourchannel.',
    placeholder: '-1001234567890',
  },
  retentionDaysEvents: {
    label: 'Keep events and errors for (days)',
    hint: 'Older events, requests, logs and errors are deleted by the daily cleanup.',
  },
  retentionDaysReplay: {
    label: 'Keep recordings for (days)',
    hint: 'Recordings are the biggest data. Shorter than events is common.',
  },
  ingestAllowBots: {
    label: 'Record bots and headless browsers',
    hint: 'Off by default. Turn on for end-to-end tests that use a headless browser.',
  },
};

const GROUPS: { id: SettingGroup; title: string; description: string; icon: typeof IconBell }[] = [
  {
    id: 'alerts',
    title: 'Alert channels',
    description: 'Where alerts are delivered. Rules live on the Alerts page.',
    icon: IconBell,
  },
  {
    id: 'retention',
    title: 'Data retention',
    description: 'How long data is kept. Applies at the next daily cleanup.',
    icon: IconDatabase,
  },
  {
    id: 'ingest',
    title: 'Recording',
    description: 'What the server accepts from your sites.',
    icon: IconFilter,
  },
];

function Source({ s }: { s: SettingView }) {
  if (s.locked) {
    return (
      <p className="text-xs text-muted">
        Set by the <code>{s.env}</code> environment variable. Remove it there to edit it here.
      </p>
    );
  }
  return (
    <p className="text-xs text-muted">
      {s.source === 'dashboard' ? 'Saved here.' : `Default. Can also be set with ${s.env}.`}
    </p>
  );
}

function BooleanRow({ s }: { s: SettingView }) {
  const save = useSaveSetting();
  const copy = COPY[s.key];
  return (
    <li className="flex flex-col gap-1 rounded-lg bg-surface px-3 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">{copy.label}</span>
        <Switch.Root
          aria-label={copy.label}
          checked={s.value === true}
          disabled={s.locked || save.isPending}
          onCheckedChange={(v) => save.mutate({ key: s.key, value: v })}
          className="relative h-6 w-11 rounded-full border-2 border-line bg-sunken data-[checked]:bg-accent data-[disabled]:opacity-50"
        >
          <Switch.Thumb className="block size-4 translate-x-0.5 rounded-full border-2 border-line bg-raised transition-transform data-[checked]:translate-x-5" />
        </Switch.Root>
      </div>
      <p className="text-xs text-muted">{copy.hint}</p>
      <Source s={s} />
      {save.isError ? (
        <p role="alert" className="text-xs text-accent-ink">
          {save.error.message}
        </p>
      ) : null}
    </li>
  );
}

function ValueRow({ s }: { s: SettingView }) {
  const save = useSaveSetting();
  const copy = COPY[s.key];
  const secret = s.kind === 'secret';
  const number = s.kind === 'number';
  const [draft, setDraft] = useState(secret || s.value === null ? '' : String(s.value));
  const [saved, setSaved] = useState(false);
  const empty = draft.trim() === '';
  const numberBad = number && !empty && !/^\d+$/.test(draft.trim());

  const run = (value: string | number | null) => {
    setSaved(false);
    save.mutate(
      { key: s.key, value },
      {
        onSuccess: (view) => {
          setSaved(true);
          setDraft(secret || view.value === null ? '' : String(view.value));
        },
      },
    );
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (empty || numberBad || s.locked) return;
    run(number ? Number(draft.trim()) : draft.trim());
  };

  return (
    <li className="flex flex-col gap-2 rounded-lg bg-surface px-3 py-3">
      <form onSubmit={submit} className="flex flex-col gap-2">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          <span className="flex items-center justify-between gap-2">
            {copy.label}
            {secret ? (
              <span className="text-xs font-normal text-muted">{s.set ? 'Saved' : 'Not set'}</span>
            ) : null}
          </span>
          <input
            type={secret ? 'password' : 'text'}
            autoComplete="off"
            spellCheck={false}
            inputMode={number ? 'numeric' : undefined}
            value={s.locked && !secret ? String(s.value ?? '') : draft}
            disabled={s.locked}
            placeholder={s.locked && secret ? 'Set by environment' : (copy.placeholder ?? '')}
            aria-invalid={numberBad}
            onChange={(e) => {
              setSaved(false);
              setDraft(e.target.value);
            }}
            className="h-10 rounded-lg border-2 border-line bg-raised px-3 text-sm font-normal text-ink placeholder:text-muted disabled:opacity-60 aria-[invalid=true]:border-accent"
          />
        </label>
        <p className="text-xs text-muted">{copy.hint}</p>
        <Source s={s} />
        {numberBad ? <p className="text-xs text-accent-ink">Use a whole number.</p> : null}
        {!s.locked ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="primary" disabled={empty || numberBad || save.isPending}>
              {save.isPending ? 'Saving…' : 'Save'}
            </Button>
            {s.source === 'dashboard' ? (
              <Button type="button" disabled={save.isPending} onClick={() => run(null)}>
                {secret ? 'Remove' : 'Use default'}
              </Button>
            ) : null}
            {saved ? (
              <span role="status" className="text-sm">
                Saved.
              </span>
            ) : null}
          </div>
        ) : null}
        {save.isError ? (
          <p role="alert" className="text-xs text-accent-ink">
            {save.error.message}
          </p>
        ) : null}
      </form>
    </li>
  );
}

export function SettingsPage() {
  const settings = useSettings();
  return (
    <div className="flex flex-col gap-5 p-4 pb-10">
      <PageHeader
        icon={IconSettings}
        title="Settings"
        description="Change how the server behaves without a restart. A value set by an environment variable is locked here."
      />
      {settings.isPending ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="Loading settings"
          className="flex flex-col gap-3"
        >
          <div className="h-40 animate-pulse rounded-2xl bg-raised" />
          <div className="h-40 animate-pulse rounded-2xl bg-raised" />
        </div>
      ) : settings.isError ? (
        <StateView
          tone="error"
          title="Could not load settings"
          description={settings.error.message}
          action={
            <Button variant="primary" onClick={() => void settings.refetch()}>
              Try again
            </Button>
          }
        />
      ) : (
        GROUPS.map((g) => (
          <Section key={g.id} title={g.title} description={g.description} icon={g.icon}>
            <ul className="flex flex-col gap-3">
              {settings.data.items
                .filter((s) => s.group === g.id)
                .map((s) =>
                  s.kind === 'boolean' ? (
                    <BooleanRow key={s.key} s={s} />
                  ) : (
                    <ValueRow key={`${s.key}:${s.source}:${String(s.value)}`} s={s} />
                  ),
                )}
            </ul>
            {g.id === 'alerts' ? (
              <p className="text-sm text-muted">
                After saving, use{' '}
                <Link to="/alerts" className="underline">
                  Send test
                </Link>{' '}
                on the Alerts page to check a channel.
              </p>
            ) : null}
          </Section>
        ))
      )}
    </div>
  );
}
