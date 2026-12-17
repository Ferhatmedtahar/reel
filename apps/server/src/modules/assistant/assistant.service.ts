import {
  ASSISTANT_MAX_ATTACHMENTS,
  ASSISTANT_MAX_IMAGE_BYTES,
  ASSISTANT_MAX_INPUT_CHARS,
  ASSISTANT_MAX_PINS,
  ASSISTANT_STEP_ARGS_CHARS,
  ASSISTANT_STEP_PREVIEW_CHARS,
  ASSISTANT_THOUGHTS_CHARS,
  ASSISTANT_MAX_TEXT_FILE_BYTES,
  ASSISTANT_RATE_PER_MINUTE,
  ASSISTANT_TITLE_CHARS,
  MAX_PAGE_SIZE,
  parseModelList,
  providerOfModel,
  type AssistantModelOption,
  type AssistantProvider,
  type AdminMe,
  type AssistantBlocker,
  type AssistantChat,
  type AssistantChatDetail,
  type AssistantMessage,
  type AssistantStatus,
  type AssistantStreamEvent,
  type AssistantSuggestions,
  type AssistantToolUse,
  type Page,
  type PageQuery,
} from '@app/shared';
import { assistantSendBodySchema } from '@app/shared';
import type { z } from 'zod';
import { newId } from '../../common/ids.ts';
import { LoggerProvider } from '../../common/logger.ts';
import { Config } from '../../config/config.ts';
import {
  BadRequestException,
  ConflictException,
  defineProvider,
  NotFoundException,
} from '../../core/index.ts';
import { AnalyticsService } from '../analytics/analytics.service.ts';
import { ErrorsService } from '../errors/errors.service.ts';
import { McpService } from '../mcp/mcp.service.ts';
import { ProjectsService } from '../projects/projects.service.ts';
import { SessionsService } from '../sessions/sessions.service.ts';
import { SettingsService } from '../settings/settings.service.ts';
import { attachmentParts } from './assistant.attachments.ts';
import {
  AssistantModel,
  ModelError,
  type ModelContent,
  type ModelPart,
} from './assistant.model.ts';
import { systemPrompt } from './assistant.prompt.ts';
import { AssistantRepo } from './assistant.repo.ts';
import { buildSuggestions } from './assistant.suggest.ts';

/** Messages of the chat the model sees, the new one included. */
export const HISTORY_LIMIT = 20;
/** Tool calls per reply. A reply that wants more is stopped with what it has. */
export const MAX_TOOL_CALLS = 8;
/** Model rounds per reply (one round can ask for several tools at once). */
const MAX_ROUNDS = 6;
/** A tool result is cut here before it goes to the model (tokens cost money and context). */
export const TOOL_RESULT_CHARS = 30_000;
const ACTOR = 'Assistant';
const DAY = 86_400_000;

type SendBody = z.output<typeof assistantSendBodySchema>;
export type Emit = (event: AssistantStreamEvent) => void;

const BLOCKER_TEXT: Record<AssistantBlocker, string> = {
  disabled: 'The assistant is turned off. Turn it on in Settings.',
  no_key: 'No API key is set for the allowed models. Add a Gemini or Claude key in Settings.',
  no_models: 'No models are allowed. Add at least one in Settings.',
};

export const AssistantService = defineProvider('AssistantService', (inject) => {
  const repo = inject(AssistantRepo);
  const settings = inject(SettingsService);
  const projects = inject(ProjectsService);
  const analytics = inject(AnalyticsService);
  const errors = inject(ErrorsService);
  const sessions = inject(SessionsService);
  const mcp = inject(McpService);
  const model = inject(AssistantModel);
  const logger = inject(LoggerProvider);
  const config = inject(Config);
  /** Admins with a reply in flight: one at a time each. */
  const inFlight = new Set<string>();

  /** The key of each provider, when one is set (env wins over Settings, see SettingsService). */
  const keyOf = (provider: AssistantProvider): string | null =>
    (provider === 'anthropic'
      ? settings.string('anthropicApiKey')
      : settings.string('geminiApiKey')) ?? null;

  /** Models on the allowlist whose provider has a key: only these are offered and accepted. */
  function readiness(): { blocker: AssistantBlocker | null; models: AssistantModelOption[] } {
    const listed = parseModelList(settings.string('assistantModels'));
    const models = listed
      .map((id) => ({ id, provider: providerOfModel(id) }))
      .filter((m) => keyOf(m.provider) !== null);
    let blocker: AssistantBlocker | null = null;
    if (!settings.bool('assistantEnabled')) blocker = 'disabled';
    else if (listed.length === 0) blocker = 'no_models';
    else if (models.length === 0) blocker = 'no_key';
    return { blocker, models };
  }

  function ownChat(id: string, admin: AdminMe): AssistantChat {
    const chat = repo.chat(id, admin.id);
    if (!chat) throw new NotFoundException('Chat not found');
    return chat;
  }

  /** History as model contents. Failed replies with no text are left out; the first turn must be the user's. */
  function historyContents(messages: AssistantMessage[]): ModelContent[] {
    const contents: ModelContent[] = messages
      .filter((m) => m.text.trim().length > 0)
      .map((m) => ({
        role: m.role === 'user' ? ('user' as const) : ('model' as const),
        parts: [{ text: m.text }],
      }));
    while (contents[0]?.role === 'model') contents.shift();
    return contents;
  }

  return {
    status(): AssistantStatus {
      const { blocker, models } = readiness();
      return {
        ready: blocker === null,
        blocker,
        models,
        defaultModel: models[0]?.id ?? null,
        limits: {
          maxInputChars: ASSISTANT_MAX_INPUT_CHARS,
          maxAttachments: ASSISTANT_MAX_ATTACHMENTS,
          maxImageBytes: ASSISTANT_MAX_IMAGE_BYTES,
          maxTextFileBytes: ASSISTANT_MAX_TEXT_FILE_BYTES,
          perMinute: ASSISTANT_RATE_PER_MINUTE,
        },
      };
    },

    /** Throws 409 unless the assistant is on, has a key and at least one model. */
    requireReady(): void {
      const { blocker } = readiness();
      if (blocker) throw new ConflictException(`Assistant is not set up. ${BLOCKER_TEXT[blocker]}`);
    },

    suggestions(projectId: string, now = Date.now()): AssistantSuggestions {
      projects.get(projectId);
      return buildSuggestions(
        {
          totals: (from, to) => analytics.overview({ projectId, from, to, tz: 'UTC' }).totals,
          openIssues: (from, to) =>
            errors.list({ projectId, status: 'open', from, to, limit: MAX_PAGE_SIZE }).items,
          sessionsWithErrors: (from, to) =>
            sessions.list({ projectId, from, to, hasErrors: true, limit: MAX_PAGE_SIZE }).items
              .length,
        },
        now,
      );
    },

    chats(projectId: string, admin: AdminMe, q: PageQuery): Page<AssistantChat> {
      projects.get(projectId);
      return repo.chats(projectId, admin.id, q.cursor, q.limit);
    },

    chat(id: string, admin: AdminMe): AssistantChatDetail {
      const chat = ownChat(id, admin);
      return { chat, messages: repo.messages(chat.id) };
    },

    pinnedChats(projectId: string, admin: AdminMe): { items: AssistantChat[] } {
      projects.get(projectId);
      return { items: repo.pinnedChats(projectId, admin.id) };
    },

    /** Pins or unpins a chat. At most ASSISTANT_MAX_PINS pinned chats per project. */
    setPinned(id: string, admin: AdminMe, pinned: boolean): AssistantChat {
      const chat = ownChat(id, admin);
      if (pinned && !chat.pinned) {
        if (repo.pinCount(chat.projectId, admin.id) >= ASSISTANT_MAX_PINS) {
          throw new ConflictException(
            `You can pin up to ${ASSISTANT_MAX_PINS} chats per project. Unpin one first.`,
          );
        }
        repo.setPinned(id, Date.now());
      } else if (!pinned && chat.pinned) {
        repo.setPinned(id, null);
      }
      return ownChat(id, admin);
    },

    deleteChat(id: string, admin: AdminMe): void {
      if (!repo.deleteChat(id, admin.id)) throw new NotFoundException('Chat not found');
    },

    /**
     * Checks everything that can fail before the reply starts streaming (so failures are normal HTTP errors),
     * saves the user's message and takes the admin's in-flight slot. Returns the function that streams the
     * reply; it always releases the slot.
     */
    prepare(admin: AdminMe, body: SendBody) {
      const { blocker, models } = readiness();
      if (blocker) {
        throw new ConflictException(`Assistant is not set up. ${BLOCKER_TEXT[blocker]}`);
      }
      const chosen = models.find((m) => m.id === body.model);
      const key = chosen ? keyOf(chosen.provider) : null;
      if (!chosen || !key) {
        throw new BadRequestException('That model is not allowed. Pick one from the list.');
      }
      const project = projects.get(body.projectId);
      const chatBefore = body.chatId ? ownChat(body.chatId, admin) : null;
      if (chatBefore && chatBefore.projectId !== project.id) {
        throw new NotFoundException('Chat not found');
      }
      const fileParts = attachmentParts(body.attachments);
      if (inFlight.has(admin.id)) {
        throw new ConflictException('A reply is still being written. Wait for it or stop it.');
      }
      inFlight.add(admin.id);

      try {
        const now = Date.now();
        const chat =
          chatBefore ??
          repo.insertChat({
            id: newId(now),
            projectId: project.id,
            adminId: admin.id,
            title: titleOf(body.message),
            pinnedAt: null,
            createdAt: now,
            updatedAt: now,
          });
        const earlier = repo.recentMessages(chat.id, HISTORY_LIMIT - 1);
        const userMessage = repo.insertMessage({
          id: newId(now),
          chatId: chat.id,
          role: 'user',
          text: body.message,
          meta: { attachments: body.attachments.map((a) => ({ name: a.name, type: a.type })) },
          createdAt: now,
        });
        repo.touchChat(chat.id, now);

        const contents: ModelContent[] = [
          ...historyContents(earlier),
          { role: 'user', parts: [...fileParts, { text: body.message }] },
        ];

        const run = async (emit: Emit, signal: AbortSignal): Promise<void> => {
          const tools = mcp.local(
            { adminId: admin.id, actor: ACTOR },
            [project.id],
            TOOL_RESULT_CHARS,
          );
          const system = systemPrompt({
            project,
            dashboardUrl: config.PUBLIC_URL,
            now: Date.now(),
          });
          const used: AssistantToolUse[] = [];
          let text = '';
          let thoughts = '';
          let error: string | null = null;

          emit({ type: 'chat', chat: { ...chat, updatedAt: now }, userMessage });
          try {
            for (let round = 0; ; round++) {
              emit({ type: 'phase', phase: 'thinking' });
              let writing = false;
              const { parts } = await model.round({
                apiKey: key,
                model: body.model,
                system,
                contents,
                tools: tools.declarations,
                signal,
                onText: (t) => {
                  if (!writing) {
                    writing = true;
                    emit({ type: 'phase', phase: 'writing' });
                    // Text from an earlier round ("Let me check…"): keep it apart from this one.
                    if (text && !text.endsWith('\n')) {
                      text += '\n\n';
                      emit({ type: 'delta', text: '\n\n' });
                    }
                  }
                  text += t;
                  emit({ type: 'delta', text: t });
                },
                onThought: (t) => {
                  const room = ASSISTANT_THOUGHTS_CHARS - thoughts.length;
                  if (room <= 0) return;
                  const piece =
                    thoughts && !thoughts.endsWith('\n') && /^[*#]/.test(t) ? `\n\n${t}` : t;
                  thoughts += piece.slice(0, room);
                  emit({ type: 'thought', text: piece.slice(0, room) });
                },
              });
              const calls = parts.filter((p) => p.functionCall);
              if (calls.length === 0) break;
              if (round + 1 >= MAX_ROUNDS) {
                error =
                  'Stopped: the investigation needed too many steps. Ask a narrower question.';
                break;
              }
              contents.push({ role: 'model', parts });
              const responses: ModelPart[] = [];
              for (const c of calls) {
                const name = c.functionCall?.name ?? '';
                let out: { ok: boolean; text: string };
                if (used.length >= MAX_TOOL_CALLS) {
                  out = {
                    ok: false,
                    text: 'Tool budget for this reply is used up. Answer now with what you have.',
                  };
                } else {
                  const id = `t${used.length + 1}`;
                  const args = cut(
                    JSON.stringify(c.functionCall?.args ?? {}),
                    ASSISTANT_STEP_ARGS_CHARS,
                  );
                  emit({ type: 'phase', phase: 'tool', tool: name });
                  emit({ type: 'tool_start', id, name, args });
                  const started = Date.now();
                  out = tools.call(name, c.functionCall?.args ?? {});
                  const ms = Date.now() - started;
                  const preview = cut(out.text, ASSISTANT_STEP_PREVIEW_CHARS);
                  used.push({ name, ok: out.ok, args, ms, preview });
                  emit({ type: 'tool_end', id, ok: out.ok, ms, preview });
                }
                responses.push({
                  functionResponse: {
                    id: c.functionCall?.id,
                    name,
                    response: out.ok ? { output: out.text } : { error: out.text },
                  },
                });
              }
              contents.push({ role: 'user', parts: responses });
            }
          } catch (err) {
            if (signal.aborted) error = 'Stopped.';
            else if (err instanceof ModelError) error = err.message;
            else {
              logger.error({ err }, 'assistant reply failed');
              error = 'Something went wrong while writing the reply.';
            }
          } finally {
            inFlight.delete(admin.id);
          }

          if (!text.trim() && !error) error = 'The model returned an empty reply. Try rephrasing.';
          const savedAt = Date.now();
          const message = repo.insertMessage({
            id: newId(savedAt),
            chatId: chat.id,
            role: 'assistant',
            text,
            meta: { model: body.model, tools: used, thoughts, error },
            createdAt: savedAt,
          });
          repo.touchChat(chat.id, savedAt);
          if (signal.aborted) return;
          emit(
            error ? { type: 'error', message: error, saved: message } : { type: 'done', message },
          );
        };
        return { run };
      } catch (err) {
        inFlight.delete(admin.id);
        throw err;
      }
    },

    /** Daily: chats untouched for longer than their project's events retention are deleted. */
    prune(now = Date.now()): number {
      const globalDays = settings.number('retentionDaysEvents');
      const overrides = new Map(projects.retentionOverrides().map((p) => [p.id, p.eventsDays]));
      let deleted = 0;
      for (const p of projects.all()) {
        const days = overrides.get(p.id) ?? globalDays;
        deleted += repo.deleteChatsBefore(p.id, now - days * DAY);
      }
      return deleted;
    },
  };
});

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** First line of the first message, cut at a word boundary. */
export function titleOf(message: string): string {
  const line = message.trim().split('\n')[0]!.replace(/\s+/g, ' ');
  if (line.length <= ASSISTANT_TITLE_CHARS) return line;
  const cut = line.slice(0, ASSISTANT_TITLE_CHARS - 1);
  const space = cut.lastIndexOf(' ');
  return `${space > 30 ? cut.slice(0, space) : cut}…`;
}
