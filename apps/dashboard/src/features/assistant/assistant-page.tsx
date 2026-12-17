import type {
  AssistantAttachment,
  AssistantChatDetail,
  AssistantMessage,
  AssistantStatus,
  Project,
} from '@app/shared';
import { IconAlertTriangle, IconHistory, IconSparkles, IconX } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useScope } from '../../shared/state/scope.ts';
import { Select } from '../../shared/ui/select.tsx';
import { StateView } from '../../shared/ui/state-view.tsx';
import { ThinkingOrb } from '../../shared/ui/thinking-orb.tsx';
import { ProjectGate, useProjectList } from '../scope/project-gate.tsx';
import { ASSISTANT, streamMessage, useAssistantStatus, useChat, useSuggestions } from './api.ts';
import { Composer } from './composer.tsx';
import { Conversation, type Draft } from './conversation.tsx';
import { History, HistoryRail } from './history.tsx';

const MODEL_KEY = 'assistant.model';
const HISTORY_KEY = 'assistant.history';

function useModel(status: AssistantStatus | undefined) {
  const [chosen, setChosen] = useState<string | null>(() => {
    try {
      return localStorage.getItem(MODEL_KEY);
    } catch {
      return null;
    }
  });
  const models = status?.models ?? [];
  const model =
    chosen && models.some((m) => m.id === chosen) ? chosen : (status?.defaultModel ?? '');
  const set = (m: string) => {
    setChosen(m);
    try {
      localStorage.setItem(MODEL_KEY, m);
    } catch {
      /* private mode */
    }
  };
  return [model, set] as const;
}

/** A reply being streamed, and the turns sent in this visit that the server has not returned yet. */
interface Live {
  /** null until the server names the new chat. */
  chatId: string | null;
  messages: AssistantMessage[];
  draft: Draft | null;
  error: string | null;
}

function tempMessage(text: string, attachments: AssistantAttachment[]): AssistantMessage {
  return {
    id: `pending-${Date.now()}`,
    chatId: '',
    role: 'user',
    text,
    attachments: attachments.map((a) => ({ name: a.name, type: a.type })),
    tools: [],
    thoughts: '',
    model: null,
    error: null,
    createdAt: Date.now(),
  };
}

function Chat({ project }: { project: Project }) {
  const { chatId } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const status = useAssistantStatus();
  const [model, setModel] = useModel(status.data);
  const detail = useChat(chatId);
  const ready = status.data?.ready === true;
  const suggestions = useSuggestions(project.id, !chatId);
  const [live, setLive] = useState<Live | null>(null);
  const [prefill, setPrefill] = useState<{ text: string; n: number }>();
  const [showHistory, setShowHistory] = useState(false);
  const [historyOpen, setHistoryOpenState] = useState(() => {
    try {
      return localStorage.getItem(HISTORY_KEY) !== 'closed';
    } catch {
      return true;
    }
  });
  const setHistoryOpen = (open: boolean) => {
    setHistoryOpenState(open);
    try {
      localStorage.setItem(HISTORY_KEY, open ? 'open' : 'closed');
    } catch {
      /* private mode */
    }
  };
  const abort = useRef<AbortController | null>(null);
  const liveRef = useRef(live);
  liveRef.current = live;

  // Leaving the chat being written (another chat, new chat, another project) stops the reply.
  useEffect(() => {
    const current = liveRef.current;
    if (current && current.chatId !== null && current.chatId !== (chatId ?? null)) {
      abort.current?.abort();
      setLive(null);
    }
  }, [chatId]);
  useEffect(() => () => abort.current?.abort(), []);

  // A chat from another project (the project was switched): start fresh.
  useEffect(() => {
    if (detail.data && detail.data.chat.projectId !== project.id) {
      navigate('/assistant', { replace: true });
    }
  }, [detail.data, project.id, navigate]);

  const showingLive = live !== null && (live.chatId === null ? !chatId : live.chatId === chatId);
  const messages = showingLive ? live.messages : (detail.data?.messages ?? []);
  const streaming = live?.draft != null;

  const send = (text: string, attachments: AssistantAttachment[]): boolean => {
    if (!ready || streaming || !model) return false;
    const controller = new AbortController();
    abort.current = controller;
    const base: Live = {
      chatId: chatId ?? null,
      messages: [...messages, tempMessage(text, attachments)],
      draft: { text: '', phase: 'thinking', thoughts: '', steps: [], startedAt: Date.now() },
      error: null,
    };
    setLive(base);

    const update = (fn: (l: Live) => Live) => setLive((l) => (l ? fn(l) : l));
    const editDraft = (fn: (d: Draft) => Draft) =>
      update((l) => (l.draft ? { ...l, draft: fn(l.draft) } : l));
    void streamMessage(
      { projectId: project.id, chatId, model, message: text, attachments },
      controller.signal,
      (event) => {
        if (event.type === 'chat') {
          update((l) => ({
            ...l,
            chatId: event.chat.id,
            messages: [...l.messages.slice(0, -1), event.userMessage],
          }));
          if (!chatId) navigate(`/assistant/${event.chat.id}`, { replace: true });
          void qc.invalidateQueries({ queryKey: [...ASSISTANT, 'chats', project.id] });
        } else if (event.type === 'phase') {
          editDraft((d) => ({ ...d, phase: event.phase, tool: event.tool }));
        } else if (event.type === 'delta') {
          editDraft((d) => ({ ...d, text: d.text + event.text }));
        } else if (event.type === 'thought') {
          editDraft((d) => ({ ...d, thoughts: d.thoughts + event.text }));
        } else if (event.type === 'tool_start') {
          editDraft((d) => ({
            ...d,
            steps: [
              ...d.steps,
              { id: event.id, name: event.name, args: event.args, ok: true, running: true },
            ],
          }));
        } else if (event.type === 'tool_end') {
          editDraft((d) => ({
            ...d,
            steps: d.steps.map((st) =>
              st.id === event.id
                ? { ...st, ok: event.ok, ms: event.ms, preview: event.preview, running: false }
                : st,
            ),
          }));
        } else {
          const saved = event.type === 'done' ? event.message : event.saved;
          update((l) => {
            const finished = saved ? [...l.messages, saved] : l.messages;
            if (l.chatId) {
              qc.setQueryData<AssistantChatDetail>([...ASSISTANT, 'chat', l.chatId], (old) =>
                old ? { ...old, messages: finished } : old,
              );
              void qc.invalidateQueries({ queryKey: [...ASSISTANT, 'chat', l.chatId] });
            }
            return {
              ...l,
              messages: finished,
              draft: null,
              error: saved ? null : event.type === 'error' ? event.message : null,
            };
          });
        }
      },
    )
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        // Refused before streaming (limits, rate limit, not set up): take the turn back, show why.
        update((l) => ({
          ...l,
          messages: l.messages.filter((m) => !m.id.startsWith('pending-')),
          draft: null,
          error: (err as Error).message,
        }));
        setPrefill({ text, n: Date.now() });
      })
      .finally(() => {
        if (controller.signal.aborted) {
          update((l) => ({ ...l, draft: null }));
          if (liveRef.current?.chatId) {
            void qc.invalidateQueries({ queryKey: [...ASSISTANT, 'chat', liveRef.current.chatId] });
          }
        }
        void qc.invalidateQueries({ queryKey: [...ASSISTANT, 'chats', project.id] });
      });
    return true;
  };

  const stop = () => abort.current?.abort();
  const isEmpty = !chatId && messages.length === 0 && !streaming;

  const composer = (
    <Composer
      status={status.data}
      model={model}
      onModelChange={setModel}
      streaming={streaming}
      onSend={send}
      onStop={stop}
      prefill={prefill}
      autoFocus={isEmpty}
    />
  );

  const errorLine =
    showingLive && live.error ? (
      <p
        role="alert"
        className="mx-auto flex w-full max-w-3xl items-start gap-1.5 px-4 text-sm text-accent-ink"
      >
        <IconAlertTriangle size={16} stroke={1.75} aria-hidden="true" className="mt-0.5 shrink-0" />
        {live.error}
      </p>
    ) : null;

  let main;
  if (status.isError) {
    main = (
      <StateView
        tone="error"
        title="Could not load the assistant"
        description={status.error.message}
      />
    );
  } else if (chatId && detail.isError && !showingLive) {
    main = (
      <StateView
        tone="error"
        title="Chat not found"
        description="It may have been deleted or expired."
      />
    );
  } else if (isEmpty) {
    const s = suggestions.data;
    main = (
      <div className="flex min-h-full flex-col items-center justify-center gap-6 px-4 py-10">
        <ThinkingOrb mood={s?.attention ? 'thinking' : 'idle'} size={64} />
        <div className="flex max-w-xl flex-col items-center gap-2 text-center">
          <h2 className="text-2xl font-semibold tracking-tight text-balance">
            {s?.headline ?? `What do you want to know about ${project.name}?`}
          </h2>
          <p className="text-sm text-muted">
            Answers come from this project's own sessions, errors, requests and logs.
          </p>
        </div>
        <div className="w-full max-w-2xl">{composer}</div>
        {errorLine}
        {s && s.suggestions.length > 0 ? (
          <ul aria-label="Suggestions" className="flex max-w-2xl flex-wrap justify-center gap-2">
            {s.suggestions.map((sg) => (
              <li key={sg.label}>
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() => {
                    if (!send(sg.prompt, [])) setPrefill({ text: sg.prompt, n: Date.now() });
                  }}
                  className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors disabled:opacity-50 ${sg.tone === 'alert' ? 'border-accent/40 bg-accent-soft text-accent-ink hover:border-accent' : 'border-line bg-raised text-muted hover:border-line-strong hover:text-ink'}`}
                >
                  {sg.label}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  } else {
    main = (
      <div className="flex h-full min-h-0 flex-col">
        <div data-scroll className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          {chatId && detail.isPending && !showingLive ? (
            <div role="status" aria-label="Loading chat" className="mx-auto max-w-3xl p-6">
              <div className="h-24 animate-pulse rounded-xl bg-raised" />
            </div>
          ) : (
            <Conversation messages={messages} draft={showingLive ? live.draft : null} />
          )}
        </div>
        <div className="flex shrink-0 flex-col gap-2 border-t border-line bg-surface pb-2 pt-3">
          {errorLine}
          <div className="mx-auto w-full max-w-3xl px-4">{composer}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-full min-h-0">
      {/* Desktop chat list: full height next to the app sidebar, folds into a rail. Scrolls on its own. */}
      <aside
        className={`hidden shrink-0 border-r border-line bg-raised md:flex md:flex-col ${historyOpen ? 'w-64 p-3' : 'w-14 items-center py-3'}`}
      >
        {historyOpen ? (
          <History
            projectId={project.id}
            activeId={chatId}
            onCollapse={() => setHistoryOpen(false)}
          />
        ) : (
          <HistoryRail onExpand={() => setHistoryOpen(true)} />
        )}
      </aside>
      {showHistory ? (
        <div className="absolute inset-0 z-20 flex md:hidden">
          <aside className="flex w-72 max-w-[85%] flex-col border-r border-line bg-raised p-3 shadow-popup">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                aria-label="Close chats"
                className="flex size-8 items-center justify-center rounded-md text-muted hover:bg-sunken"
              >
                <IconX size={16} stroke={1.75} aria-hidden="true" />
              </button>
            </div>
            <div
              // Close after picking a chat (or New chat), not on pin or the two-step delete.
              onClick={(e) => {
                const target = e.target as HTMLElement;
                if (
                  target.closest('a') ||
                  target.closest('button')?.textContent?.includes('New chat')
                ) {
                  setShowHistory(false);
                }
              }}
              className="min-h-0 flex-1"
            >
              <History projectId={project.id} activeId={chatId} />
            </div>
          </aside>
          <button
            type="button"
            aria-label="Close chats"
            className="flex-1 bg-black/30"
            onClick={() => setShowHistory(false)}
          />
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowHistory(true)}
              aria-label="Show chats"
              className="flex size-8 items-center justify-center rounded-md border border-line bg-raised text-muted md:hidden"
            >
              <IconHistory size={16} stroke={1.75} aria-hidden="true" />
            </button>
            <IconSparkles size={20} stroke={1.75} aria-hidden="true" className="text-muted" />
            <h1 className="text-xl font-semibold tracking-tight">Assistant</h1>
          </div>
          <ProjectPicker />
        </header>
        {/* The chat scrolls on its own; the page itself never scrolls. */}
        <div
          className={`min-h-0 flex-1 ${isEmpty ? 'overflow-y-auto overflow-x-hidden' : 'overflow-hidden'}`}
        >
          {main}
        </div>
      </div>
    </div>
  );
}

/** Project picker only: the assistant chooses its own time ranges. */
function ProjectPicker() {
  const { list } = useProjectList();
  const { projectId, setProjectId } = useScope();
  const current = list.find((p) => p.id === projectId) ?? list[0];
  if (list.length === 0) return null;
  return (
    <Select
      label="Project"
      value={current?.id ?? ''}
      options={list.map((p) => ({ value: p.id, label: p.name }))}
      onValueChange={setProjectId}
    />
  );
}

export function AssistantPage() {
  return (
    // Cancels the shell's bottom padding and clips the glow effects, so only the inner columns scroll.
    <section className="-mb-8 h-[calc(100%+2rem)] min-h-0 overflow-hidden">
      <ProjectGate>{(project) => <Chat key={project.id} project={project} />}</ProjectGate>
    </section>
  );
}
