import {
  IconBell,
  IconDatabase,
  IconFilter,
  IconPalette,
  IconSettings,
  IconSparkles,
} from '@tabler/icons-react';
import type { SettingGroup, SettingKey, SettingView } from '@app/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Switch } from '../../shared/ui/switch.tsx';
import { Button } from '../../shared/ui/button.tsx';
import { PageHeader } from '../../shared/ui/page-header.tsx';
import { Section } from '../../shared/ui/section.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { AccentPicker } from './accent-picker.tsx';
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
  assistantEnabled: {
    label: 'Turn on the assistant',
    hint: "Each question sends this project's data (sessions, page text, user ids, logs, errors) to the AI provider of the model you pick (Google Gemini or Anthropic Claude). Off by default.",
  },
  geminiApiKey: {
    label: 'Gemini API key',
    hint: 'From Google AI Studio. Stored encrypted and never shown again. Without it the assistant stays off.',
    placeholder: 'AIza…',
  },
  anthropicApiKey: {
    label: 'Claude (Anthropic) API key',
    hint: 'From console.anthropic.com. Stored encrypted and never shown again. Enables the claude-* models.',
    placeholder: 'sk-ant-…',
  },
  assistantModels: {
    label: 'Allowed models',
    hint: 'Comma separated. claude-* ids use the Claude key, the rest use the Gemini key. Only models with a key are offered; the first of those is the default.',
    placeholder: 'gemini-3.1-flash-lite, claude-sonnet-5-5, claude-opus-5-5',
  },
};

const GROUPS: { id: SettingGroup; title: string; icon: typeof IconBell }[] = [
  {
    id: 'alerts',
    title: 'Alert channels',
    icon: IconBell,
  },
  {
    id: 'retention',
    title: 'Data retention',
    icon: IconDatabase,
  },
  {
    id: 'ingest',
    title: 'Recording',
    icon: IconFilter,
  },
  {
    id: 'assistant',
    title: 'Assistant (Gemini and Claude)',
    icon: IconSparkles,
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
    <li className="flex flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">{copy.label}</span>
        <Switch
          aria-label={copy.label}
          checked={s.value === true}
          disabled={s.locked || save.isPending}
          onCheckedChange={(v) => save.mutate({ key: s.key, value: v })}
        />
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
    <li className="flex flex-col gap-2 rounded-lg border border-line bg-surface px-3 py-3">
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
            className="field h-10 px-3 text-sm font-normal placeholder:text-muted disabled:opacity-60 aria-[invalid=true]:border-accent"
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
      <PageHeader icon={IconSettings} title="Settings" />
      <Section icon={IconPalette} title="Appearance">
        <AccentPicker />
      </Section>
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
          <Section key={g.id} title={g.title} icon={g.icon}>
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
