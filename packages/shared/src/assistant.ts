import { z } from 'zod';

/** Limits shared by the dashboard (checked before sending) and the server (enforced). */
export const ASSISTANT_MAX_INPUT_CHARS = 4000;
export const ASSISTANT_MAX_ATTACHMENTS = 3;
/** Decoded bytes. The dashboard downscales screenshots to this side length and re-encodes them first. */
export const ASSISTANT_MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const ASSISTANT_IMAGE_MAX_SIDE = 2048;
export const ASSISTANT_MAX_TEXT_FILE_BYTES = 256 * 1024;
/** Whole request, read with a hard cap before JSON parsing: 3 base64 images plus text and JSON overhead. */
export const ASSISTANT_MAX_BODY_BYTES = 9 * 1024 * 1024;
/** Messages per minute per admin. */
export const ASSISTANT_RATE_PER_MINUTE = 5;
export const ASSISTANT_TITLE_CHARS = 60;
/** Pinned chats per project. */
export const ASSISTANT_MAX_PINS = 20;

export const ASSISTANT_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const ASSISTANT_TEXT_TYPES = ['text/plain', 'application/json'] as const;
export const ASSISTANT_ATTACHMENT_TYPES = [
  ...ASSISTANT_IMAGE_TYPES,
  ...ASSISTANT_TEXT_TYPES,
] as const;
export type AssistantAttachmentType = (typeof ASSISTANT_ATTACHMENT_TYPES)[number];
/** File extensions the picker offers for text attachments. */
export const ASSISTANT_TEXT_EXTENSIONS = ['.txt', '.log', '.json'] as const;

/** Base64 length that decodes to at most `bytes`. */
const b64Len = (bytes: number) => Math.ceil(bytes / 3) * 4;

export const assistantAttachmentSchema = z.object({
  name: z.string().trim().min(1).max(120),
  type: z.enum(ASSISTANT_ATTACHMENT_TYPES),
  /** Base64 of the file bytes (no `data:` prefix). */
  data: z
    .string()
    .min(1)
    .max(b64Len(Math.max(ASSISTANT_MAX_IMAGE_BYTES, ASSISTANT_MAX_TEXT_FILE_BYTES)))
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Must be base64'),
});
export type AssistantAttachment = z.infer<typeof assistantAttachmentSchema>;

/** Model ids look like `gemini-4-hydrogen`. The server also checks the id against the allowlist. */
export const assistantModelIdSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9][a-z0-9.-]*$/, 'Not a model id');

export const assistantSendBodySchema = z.object({
  projectId: z.string().min(1).max(64),
  /** Omit to start a new chat. */
  chatId: z.string().min(1).max(64).optional(),
  model: assistantModelIdSchema,
  message: z.string().trim().min(1, 'Write a message').max(ASSISTANT_MAX_INPUT_CHARS),
  attachments: z.array(assistantAttachmentSchema).max(ASSISTANT_MAX_ATTACHMENTS).default([]),
});
export type AssistantSendBody = z.input<typeof assistantSendBodySchema>;

export const assistantProjectQuerySchema = z.object({ projectId: z.string().min(1).max(64) });
export const assistantChatParamsSchema = z.object({ id: z.string().min(1).max(64) });
export const assistantPinBodySchema = z.object({ pinned: z.boolean() });
export type AssistantPinBody = z.infer<typeof assistantPinBodySchema>;

export const ASSISTANT_PROVIDERS = ['gemini', 'anthropic'] as const;
export type AssistantProvider = (typeof ASSISTANT_PROVIDERS)[number];
export const ASSISTANT_PROVIDER_LABEL: Record<AssistantProvider, string> = {
  gemini: 'Google Gemini',
  anthropic: 'Anthropic Claude',
};

/** Which provider serves a model id. Claude ids start with `claude-`; everything else is a Gemini id. */
export function providerOfModel(id: string): AssistantProvider {
  return id.startsWith('claude-') ? 'anthropic' : 'gemini';
}

export interface AssistantModelOption {
  id: string;
  provider: AssistantProvider;
}

/** Why the assistant cannot answer, or null when it can. */
export type AssistantBlocker = 'disabled' | 'no_key' | 'no_models';

export interface AssistantStatus {
  ready: boolean;
  blocker: AssistantBlocker | null;
  /** Only models whose provider has a key set. */
  models: AssistantModelOption[];
  defaultModel: string | null;
  limits: {
    maxInputChars: number;
    maxAttachments: number;
    maxImageBytes: number;
    maxTextFileBytes: number;
    perMinute: number;
  };
}

export interface AssistantChat {
  id: string;
  projectId: string;
  title: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

/** One MCP tool call the assistant made. Shown as a step under the reply. */
export interface AssistantToolUse {
  name: string;
  ok: boolean;
  /** Arguments as JSON, cut short. Absent on chats saved before steps were recorded. */
  args?: string;
  ms?: number;
  /** Start of the result (or the error), cut short. Plain text, never rendered as Markdown. */
  preview?: string;
}

/** Stored per step: kept small, the full result only ever goes to the model. */
export const ASSISTANT_STEP_ARGS_CHARS = 600;
export const ASSISTANT_STEP_PREVIEW_CHARS = 1200;
export const ASSISTANT_THOUGHTS_CHARS = 8000;

export interface AssistantMessage {
  id: string;
  chatId: string;
  role: 'user' | 'assistant';
  text: string;
  /** Names only: attachment bytes are never stored. */
  attachments: { name: string; type: AssistantAttachmentType }[];
  tools: AssistantToolUse[];
  /** The model's thought summary for this reply, when it shared one. */
  thoughts: string;
  model: string | null;
  /** Set when the reply stopped early (error or cancelled). `text` holds what arrived before. */
  error: string | null;
  createdAt: number;
}

export interface AssistantChatDetail {
  chat: AssistantChat;
  messages: AssistantMessage[];
}

export type AssistantSuggestionTone = 'alert' | 'info';

export interface AssistantSuggestion {
  label: string;
  prompt: string;
  tone: AssistantSuggestionTone;
}

export interface AssistantSuggestions {
  headline: string;
  /** True when something looks wrong: the page leads with "let's investigate". */
  attention: boolean;
  suggestions: AssistantSuggestion[];
}

export type AssistantPhase = 'thinking' | 'tool' | 'writing';

/** One line of the `application/x-ndjson` reply stream. */
export type AssistantStreamEvent =
  | { type: 'chat'; chat: AssistantChat; userMessage: AssistantMessage }
  | { type: 'phase'; phase: AssistantPhase; tool?: string }
  | { type: 'delta'; text: string }
  | { type: 'thought'; text: string }
  | { type: 'tool_start'; id: string; name: string; args: string }
  | { type: 'tool_end'; id: string; ok: boolean; ms: number; preview: string }
  | { type: 'done'; message: AssistantMessage }
  | { type: 'error'; message: string; saved: AssistantMessage | null };
