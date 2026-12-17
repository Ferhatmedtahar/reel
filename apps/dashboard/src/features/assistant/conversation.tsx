import type { AssistantMessage, AssistantPhase, AssistantToolUse } from '@app/shared';
import {
  IconAlertTriangle,
  IconBulb,
  IconCheck,
  IconChevronRight,
  IconFile,
  IconLoader2,
  IconPhoto,
  IconX,
} from '@tabler/icons-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ThinkingOrb } from '../../shared/ui/thinking-orb.tsx';
import { SafeMarkdown } from './markdown.tsx';
import { toolLabel } from './tool-labels.ts';

/** A tool call while the reply is being written: running until its result arrives. */
export interface LiveStep extends AssistantToolUse {
  id: string;
  running: boolean;
}

export interface Draft {
  text: string;
  phase: AssistantPhase;
  tool?: string;
  thoughts: string;
  steps: LiveStep[];
  startedAt: number;
}

const seconds = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

/** Ticks once a second while `on`, so the "working for N s" label stays live. */
function useElapsed(since: number, on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return Math.max(0, Math.floor((now - since) / 1000));
}

/** One MCP call: label, status, time; expands to the arguments and the start of the result. */
function StepRow({ step }: { step: LiveStep | AssistantToolUse }) {
  const [open, setOpen] = useState(false);
  const running = 'running' in step && step.running;
  const hasDetail = !!(step.args || step.preview);
  return (
    <li className="flex flex-col">
      <button
        type="button"
        disabled={!hasDetail}
        aria-expanded={hasDetail ? open : undefined}
        onClick={() => setOpen((o) => !o)}
        className="group flex items-center gap-2 rounded-md px-1.5 py-1 text-left text-xs text-muted hover:bg-sunken hover:text-ink disabled:hover:bg-transparent disabled:hover:text-muted"
      >
        {running ? (
          <IconLoader2
            size={13}
            stroke={2}
            aria-hidden="true"
            className="animate-spin text-accent-ink"
          />
        ) : step.ok ? (
          <IconCheck size={13} stroke={2} aria-hidden="true" className="text-muted" />
        ) : (
          <IconX size={13} stroke={2} aria-hidden="true" className="text-accent-ink" />
        )}
        <span className="text-ink">{toolLabel(step.name)}</span>
        <code className="font-mono text-[11px] text-muted">{step.name}</code>
        {step.ms !== undefined && !running ? (
          <span className="tabular-nums text-muted/80">{seconds(step.ms)}</span>
        ) : null}
        {!running && !step.ok ? <span className="text-accent-ink">failed</span> : null}
        {hasDetail ? (
          <IconChevronRight
            size={13}
            stroke={2}
            aria-hidden="true"
            className={`ml-auto shrink-0 transition-transform ${open ? 'rotate-90' : ''}`}
          />
        ) : null}
      </button>
      {open ? (
        <div className="mb-1 ml-6 flex flex-col gap-1.5 border-l border-line pl-3 pt-1">
          {step.args ? (
            <div>
              <p className="text-[11px] font-medium text-muted">Arguments</p>
              <pre className="mt-0.5 max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-sunken p-2 font-mono text-[11px] text-ink [overflow-wrap:anywhere]">
                {step.args}
              </pre>
            </div>
          ) : null}
          {step.preview ? (
            <div>
              <p className="text-[11px] font-medium text-muted">
                {step.ok ? 'Result (start)' : 'Error'}
              </p>
              {/* Plain text on purpose: results carry visitor data and are never rendered as Markdown. */}
              <pre className="mt-0.5 max-h-56 overflow-auto whitespace-pre-wrap rounded-md bg-sunken p-2 font-mono text-[11px] text-ink [overflow-wrap:anywhere]">
                {step.preview}
              </pre>
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/**
 * The work behind a reply, folded like other agents do: "Thought · used 3 tools". Open while the reply is being
 * written, closed once it is done; the admin can toggle it either way.
 */
function Steps({
  thoughts,
  steps,
  live,
  elapsed,
  status,
}: {
  thoughts: string;
  steps: (LiveStep | AssistantToolUse)[];
  live: boolean;
  elapsed?: number;
  status?: string;
}) {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = userOpen ?? live;
  if (!live && !thoughts && steps.length === 0) return null;

  const parts: string[] = [];
  if (live) parts.push(`${status ?? 'Working'}${elapsed !== undefined ? ` · ${elapsed}s` : ''}`);
  else if (thoughts) parts.push('Thought it through');
  if (steps.length > 0) parts.push(`used ${steps.length} ${steps.length === 1 ? 'tool' : 'tools'}`);
  const failed = steps.filter((s) => !s.ok && !('running' in s && s.running)).length;
  if (failed > 0) parts.push(`${failed} failed`);

  return (
    <div className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setUserOpen(!open)}
        className="flex w-fit items-center gap-1.5 rounded-md py-0.5 pr-1.5 text-sm text-muted hover:text-ink"
      >
        <span className={live ? 'animate-pulse' : ''}>{parts.join(' · ')}</span>
        <IconChevronRight
          size={14}
          stroke={2}
          aria-hidden="true"
          className={`transition-transform ${open ? 'rotate-90' : ''}`}
        />
      </button>
      {open ? (
        <div className="mt-1.5 flex flex-col gap-2 border-l-2 border-line pl-3">
          {thoughts ? (
            <div className="flex gap-2 text-muted">
              <IconBulb size={14} stroke={1.75} aria-hidden="true" className="mt-0.5 shrink-0" />
              <div className="max-h-72 min-w-0 flex-1 overflow-y-auto text-xs [&_*]:text-muted [&_p]:my-1 [&_strong]:text-ink">
                <SafeMarkdown text={thoughts} />
              </div>
            </div>
          ) : live && steps.length === 0 ? (
            <p className="text-xs text-muted">Waiting for the model…</p>
          ) : null}
          {steps.length > 0 ? (
            <ul aria-label="Tool calls" className="flex flex-col">
              {steps.map((s, i) => (
                <StepRow key={'id' in s ? s.id : `${s.name}-${i}`} step={s} />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function UserBubble({ m }: { m: AssistantMessage }) {
  return (
    <li className="flex flex-col items-end gap-1.5">
      {m.attachments.length > 0 ? (
        <ul className="flex flex-wrap justify-end gap-1.5" aria-label="Attached">
          {m.attachments.map((a, i) => (
            <li
              key={`${a.name}-${i}`}
              className="flex items-center gap-1 rounded-md border border-line bg-sunken px-2 py-1 text-xs text-muted"
              title="Attachments are sent once and not kept"
            >
              {a.type.startsWith('image/') ? (
                <IconPhoto size={13} stroke={1.75} aria-hidden="true" />
              ) : (
                <IconFile size={13} stroke={1.75} aria-hidden="true" />
              )}
              <span className="max-w-40 truncate">{a.name}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-sunken px-3.5 py-2 text-sm text-ink [overflow-wrap:anywhere]">
        {m.text}
      </div>
    </li>
  );
}

function AssistantTurn({ m }: { m: AssistantMessage }) {
  return (
    <li className="flex gap-3">
      <div className="pt-0.5">
        <ThinkingOrb mood="idle" size={20} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Steps thoughts={m.thoughts ?? ''} steps={m.tools} live={false} />
        {m.text ? <SafeMarkdown text={m.text} /> : null}
        {m.error ? (
          <p className="flex items-start gap-1.5 text-sm text-accent-ink">
            <IconAlertTriangle
              size={16}
              stroke={1.75}
              aria-hidden="true"
              className="mt-0.5 shrink-0"
            />
            {m.error}
          </p>
        ) : null}
        {m.model ? <p className="text-[11px] text-muted/70">{m.model}</p> : null}
      </div>
    </li>
  );
}

const PHASE_TEXT: Record<AssistantPhase, string> = {
  thinking: 'Thinking',
  tool: 'Looking at your data',
  writing: 'Writing',
};

function DraftTurn({ draft }: { draft: Draft }) {
  const elapsed = useElapsed(draft.startedAt, true);
  const status = draft.phase === 'tool' ? toolLabel(draft.tool) : PHASE_TEXT[draft.phase];
  return (
    <li className="flex gap-3">
      <div className="pt-0.5">
        <ThinkingOrb mood={draft.phase} size={20} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Steps
          thoughts={draft.thoughts}
          steps={draft.steps}
          live
          elapsed={elapsed}
          status={status}
        />
        <p className="sr-only" role="status" aria-live="polite">
          {status}
        </p>
        {draft.text ? <SafeMarkdown text={draft.text} /> : null}
      </div>
    </li>
  );
}

/** The chat log. Follows new content while the reader is at the bottom; leaves them alone when they scroll up. */
export function Conversation({
  messages,
  draft,
}: {
  messages: AssistantMessage[];
  draft: Draft | null;
}) {
  const end = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  useEffect(() => {
    const scroller = end.current?.closest('[data-scroll]');
    if (!scroller) return;
    const onScroll = () => {
      pinned.current = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  }, []);

  useLayoutEffect(() => {
    if (pinned.current) end.current?.scrollIntoView({ block: 'end' });
  }, [messages, draft]);

  return (
    <div>
      <ol
        aria-label="Conversation"
        aria-busy={draft !== null}
        className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6"
      >
        {messages.map((m) =>
          m.role === 'user' ? <UserBubble key={m.id} m={m} /> : <AssistantTurn key={m.id} m={m} />,
        )}
        {draft ? <DraftTurn draft={draft} /> : null}
      </ol>
      <div ref={end} />
    </div>
  );
}
