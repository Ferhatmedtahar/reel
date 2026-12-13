import { CONSOLE_LEVELS, type ConsoleLevel, type Project, type RecordingConfig } from '@app/shared';
import { IconVideo } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button } from '../../shared/ui/button.tsx';
import { Section } from '../../shared/ui/section.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { InstallPanel } from '../projects/install-panel.tsx';
import { AnalyticsPage } from '../scope/analytics-page.tsx';
import { useRecording, useSaveRecording } from './api.ts';
import { Group, ListEditor, NumberField, ToggleRow } from './fields.tsx';

type SectionId = 'replay' | 'logs' | 'canvas' | 'conditions' | 'privacy' | 'network' | 'retention';

const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'replay', label: 'Session replay' },
  { id: 'logs', label: 'Log capture' },
  { id: 'canvas', label: 'Canvas capture' },
  { id: 'conditions', label: 'Recording conditions' },
  { id: 'privacy', label: 'Privacy and masking' },
  { id: 'network', label: 'Network capture' },
  { id: 'retention', label: 'Data retention' },
];

interface PanelProps {
  project: Project;
  config: RecordingConfig;
  set: (next: RecordingConfig) => void;
}

function ReplayPanel({ project, config, set }: PanelProps) {
  return (
    <Group>
      <p className="text-sm text-muted">
        Watch recordings of how people use your site to find problems and understand behavior.
      </p>
      <ToggleRow
        label="Record user sessions"
        hint="Off: no browser records anything for this project, and recordings already sent are ignored."
        checked={config.recordSessions}
        onChange={(v) => set({ ...config, recordSessions: v })}
      />
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Install</p>
        <InstallPanel projectId={project.id} publicKey={project.publicKey} />
        <p className="text-xs text-muted">
          Only the key goes in the page. Every setting on this screen is read from here, so changing
          it needs no code change or redeploy. Visitors pick it up on their next page load (within
          about a minute).
        </p>
      </div>
    </Group>
  );
}

const LEVEL_HINT: Record<ConsoleLevel, string> = {
  error: 'console.error',
  warn: 'console.warn',
  info: 'console.info',
  log: 'console.log',
  debug: 'console.debug',
};

function LogsPanel({ config, set }: PanelProps) {
  const logs = config.consoleLogs;
  const toggle = (level: ConsoleLevel, on: boolean) =>
    set({
      ...config,
      consoleLogs: {
        ...logs,
        levels: CONSOLE_LEVELS.filter((l) => (l === level ? on : logs.levels.includes(l))),
      },
    });
  return (
    <Group>
      <p className="text-sm text-muted">
        Capture browser console output next to recordings, shown in the session timeline. Emails,
        long numbers and keys are removed on the server. Messages are cut at 1,024 characters.
      </p>
      <ToggleRow
        label="Capture console logs"
        checked={logs.enabled}
        onChange={(v) => set({ ...config, consoleLogs: { ...logs, enabled: v } })}
      />
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Levels</p>
        {CONSOLE_LEVELS.map((level) => (
          <ToggleRow
            key={level}
            label={level}
            hint={LEVEL_HINT[level]}
            checked={logs.levels.includes(level)}
            disabled={!logs.enabled}
            onChange={(v) => toggle(level, v)}
          />
        ))}
        <p className="text-xs text-muted">
          Chattier levels (log, debug) can bury the useful lines. A page sends at most 60 logs a
          minute.
        </p>
      </div>
    </Group>
  );
}

function CanvasPanel({ config, set }: PanelProps) {
  const canvas = config.canvas;
  return (
    <Group>
      <p className="text-sm text-muted">
        Capture HTML canvas elements in recordings. Useful for charts, maps, games and editors that
        draw on a canvas. Without it, a canvas shows blank in the replay.
      </p>
      <ToggleRow
        label="Capture canvas elements"
        hint="Canvas pictures can be large, and they can show personal data. Mark such elements with data-pt-block to leave them out."
        checked={canvas.enabled}
        onChange={(v) => set({ ...config, canvas: { ...canvas, enabled: v } })}
      />
      {canvas.enabled ? (
        <NumberField
          label="Snapshots per second"
          hint="Higher is smoother and heavier. 2 to 4 is enough for most charts."
          value={canvas.fps}
          min={1}
          max={12}
          suffix="per second"
          onChange={(fps) => set({ ...config, canvas: { ...canvas, fps } })}
        />
      ) : null}
    </Group>
  );
}

function conditionsSummary(c: RecordingConfig['conditions']): string {
  const parts: string[] = [];
  if (c.urlAllow.length > 0 || c.eventTriggers.length > 0) {
    parts.push(
      `starts on ${[
        c.urlAllow.length > 0
          ? `${c.urlAllow.length} URL match${c.urlAllow.length > 1 ? 'es' : ''}`
          : '',
        c.eventTriggers.length > 0
          ? `${c.eventTriggers.length} event${c.eventTriggers.length > 1 ? 's' : ''}`
          : '',
      ]
        .filter(Boolean)
        .join(' or ')}`,
    );
  }
  if (c.sampleRate < 1) parts.push(`${Math.round(c.sampleRate * 100)}% of sessions`);
  if (c.minDurationSeconds > 0) parts.push(`kept only after ${c.minDurationSeconds} s`);
  if (c.urlBlock.length > 0)
    parts.push(
      `never on ${c.urlBlock.length} blocked URL pattern${c.urlBlock.length > 1 ? 's' : ''}`,
    );
  return parts.length === 0
    ? 'No conditions: every session is recorded.'
    : `Recording ${parts.join(', ')}.`;
}

function ConditionsPanel({ config, set }: PanelProps) {
  const c = config.conditions;
  const up = (patch: Partial<typeof c>) => set({ ...config, conditions: { ...c, ...patch } });
  return (
    <Group>
      <p className="text-sm text-muted">
        Control when recordings start and stop, and how many are kept. {conditionsSummary(c)}
      </p>
      <NumberField
        label="Sampling rate"
        hint="Share of sessions recorded. Decided once per session, so a visit is all or nothing."
        value={c.sampleRate}
        min={0}
        max={100}
        scale={100}
        suffix="% of sessions"
        onChange={(sampleRate) => up({ sampleRate })}
      />
      <NumberField
        label="Minimum duration"
        hint="A visit shorter than this is thrown away instead of uploaded. 0 keeps everything."
        value={c.minDurationSeconds}
        min={0}
        max={3600}
        suffix="seconds"
        onChange={(minDurationSeconds) => up({ minDurationSeconds })}
      />
      <NumberField
        label="Longest recording"
        hint="Recording stops after this long in one session."
        value={c.maxSessionMinutes}
        min={1}
        max={240}
        suffix="minutes"
        onChange={(maxSessionMinutes) => up({ maxSessionMinutes })}
      />
      <ListEditor
        label="Start on these URLs"
        hint="Recording starts when the visitor reaches a matching page and continues for the session. Empty: record from the first page. A pattern matches when the URL contains it; * stands for anything."
        items={c.urlAllow}
        placeholder="/checkout*"
        max={20}
        onChange={(urlAllow) => up({ urlAllow })}
      />
      <ListEditor
        label="Start on these events"
        hint="Recording starts when your code calls track() with one of these names."
        items={c.eventTriggers}
        placeholder="checkout_started"
        max={20}
        onChange={(eventTriggers) => up({ eventTriggers })}
      />
      <ListEditor
        label="Never record these URLs"
        hint="Overrides everything above. Recording pauses on a matching page and resumes when the visitor leaves it."
        items={c.urlBlock}
        placeholder="/admin"
        max={50}
        onChange={(urlBlock) => up({ urlBlock })}
      />
    </Group>
  );
}

function PrivacyPanel({ config, set }: PanelProps) {
  const p = config.privacy;
  const up = (patch: Partial<typeof p>) => set({ ...config, privacy: { ...p, ...patch } });
  return (
    <Group>
      <p className="text-sm text-muted">
        Choose what is hidden in recordings. Masking happens in the visitor's browser, so hidden
        values are never sent. Password fields and card fields are always hidden, whatever you
        choose here.
      </p>
      <ToggleRow
        label="Mask all inputs"
        hint="Typed values show as asterisks. Turn off only if your forms hold nothing personal."
        checked={p.maskAllInputs}
        onChange={(maskAllInputs) => up({ maskAllInputs })}
      />
      <ToggleRow
        label="Mask all text"
        hint="Every piece of text on the page shows as asterisks. Layout and clicks still replay."
        checked={p.maskAllText}
        onChange={(maskAllText) => up({ maskAllText })}
      />
      <ListEditor
        label="Also mask text in"
        hint="CSS selectors. Elements marked data-pt-mask are always masked."
        items={p.maskSelectors}
        placeholder=".customer-name"
        max={50}
        onChange={(maskSelectors) => up({ maskSelectors })}
      />
      <ListEditor
        label="Do not record at all"
        hint="CSS selectors. These elements are replaced by an empty box. Elements marked data-pt-block are always left out."
        items={p.blockSelectors}
        placeholder="#payment-form"
        max={50}
        onChange={(blockSelectors) => up({ blockSelectors })}
      />
    </Group>
  );
}

function NetworkPanel({ config, set }: PanelProps) {
  const n = config.network;
  return (
    <Group>
      <p className="text-sm text-muted">
        Capture the method, path, status and duration of fetch and XHR calls next to recordings, to
        find slow or failing requests. Query strings are removed.
      </p>
      <ToggleRow
        label="Capture network requests"
        checked={n.timings}
        onChange={(timings) => set({ ...config, network: { ...n, timings } })}
      />
      <ListEditor
        label="Ignore these URLs"
        hint="Calls to a matching URL are not recorded at all."
        items={n.ignoreUrls}
        placeholder="/healthz"
        max={50}
        onChange={(ignoreUrls) => set({ ...config, network: { ...n, ignoreUrls } })}
      />
      <p className="pt-2 text-sm font-medium">Headers and payloads</p>
      <p className="text-sm text-muted">
        Off by default, because they can hold personal data. What is switched on is cleaned before
        it is stored: passwords, tokens, cookies and authorization headers are replaced, emails and
        long numbers are masked, and each body is cut at 4 KB. Only text bodies are read.
      </p>
      <ToggleRow
        label="Capture headers"
        hint="Request and response headers. Authorization, cookie and token headers are always hidden."
        checked={n.headers}
        onChange={(headers) => set({ ...config, network: { ...n, headers } })}
      />
      <ToggleRow
        label="Capture request bodies"
        checked={n.requestBody}
        onChange={(requestBody) => set({ ...config, network: { ...n, requestBody } })}
      />
      <ToggleRow
        label="Capture response bodies"
        checked={n.responseBody}
        onChange={(responseBody) => set({ ...config, network: { ...n, responseBody } })}
      />
    </Group>
  );
}

function RetentionPanel({ config, set }: PanelProps) {
  const r = config.retention;
  const own = (key: 'eventsDays' | 'replayDays', label: string, fallback: number) => (
    <div className="flex flex-col gap-3">
      <ToggleRow
        label={`${label}: own limit`}
        hint="Off: the server-wide setting applies."
        checked={r[key] !== null}
        onChange={(on) => set({ ...config, retention: { ...r, [key]: on ? fallback : null } })}
      />
      {r[key] !== null ? (
        <NumberField
          label={`${label} kept for`}
          value={r[key]}
          min={1}
          max={3650}
          suffix="days"
          onChange={(days) => set({ ...config, retention: { ...r, [key]: days } })}
        />
      ) : null}
    </div>
  );
  return (
    <Group>
      <p className="text-sm text-muted">
        Data older than the limit is deleted at the daily cleanup. A project without its own limit
        follows the server-wide setting.
      </p>
      {own('replayDays', 'Recordings', 30)}
      {own('eventsDays', 'Events, requests, logs and errors', 90)}
      <Link to="/settings" className="text-sm font-semibold underline">
        Open server settings
      </Link>
    </Group>
  );
}

const PANELS: Record<SectionId, (p: PanelProps) => ReactNode> = {
  replay: ReplayPanel,
  logs: LogsPanel,
  canvas: CanvasPanel,
  conditions: ConditionsPanel,
  privacy: PrivacyPanel,
  network: NetworkPanel,
  retention: RetentionPanel,
};

function Editor({ project, saved }: { project: Project; saved: RecordingConfig }) {
  const [draft, setDraft] = useState(saved);
  const [active, setActive] = useState<SectionId>('replay');
  const save = useSaveRecording(project.id);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const Panel = PANELS[active];
  const current = SECTIONS.find((s) => s.id === active)!;

  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <nav
        aria-label="Recording settings"
        className="flex shrink-0 gap-1 overflow-x-auto px-4 pb-3 md:w-60 md:flex-col md:overflow-visible md:pb-0 md:pr-0"
      >
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-current={s.id === active ? 'page' : undefined}
            onClick={() => setActive(s.id)}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${s.id === active ? 'bg-sunken text-ink' : 'text-muted hover:bg-sunken hover:text-ink'}`}
          >
            {s.label}
          </button>
        ))}
      </nav>
      <div className="min-h-0 min-w-0 flex-1 overflow-auto px-4 pb-8">
        <div className="mx-auto flex max-w-2xl flex-col gap-4">
          <Section title={current.label}>
            <Panel project={project} config={draft} set={setDraft} />
          </Section>
          <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-raised px-4 py-3">
            <p role="status" className="text-sm text-muted">
              {save.isError ? (
                <span role="alert" className="text-accent-ink">
                  {save.error.message}
                </span>
              ) : save.isSuccess && !dirty ? (
                'Saved. Visitors pick it up on their next page load.'
              ) : dirty ? (
                'You have unsaved changes.'
              ) : (
                'No changes.'
              )}
            </p>
            <div className="flex gap-2">
              <Button disabled={!dirty || save.isPending} onClick={() => setDraft(saved)}>
                Discard
              </Button>
              <Button
                variant="primary"
                disabled={!dirty || save.isPending}
                onClick={() => save.mutate(draft)}
              >
                {save.isPending ? 'Saving…' : 'Save changes'}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Loaded({ project }: { project: Project }) {
  const recording = useRecording(project.id);
  if (recording.isPending) {
    return (
      <div role="status" aria-busy="true" aria-label="Loading settings" className="px-4">
        <div className="h-64 animate-pulse rounded-xl bg-raised" />
      </div>
    );
  }
  if (recording.isError) {
    return (
      <StateView
        tone="error"
        title="Could not load recording settings"
        description={recording.error.message}
        action={
          <Button variant="primary" onClick={() => void recording.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  // Remounts when the saved copy changes, so the draft always starts from what the server has.
  return <Editor key={JSON.stringify(recording.data)} project={project} saved={recording.data} />;
}

export function RecordingPage() {
  return (
    <AnalyticsPage title="Recording" icon={IconVideo}>
      {(project) => <Loaded key={project.id} project={project} />}
    </AnalyticsPage>
  );
}
