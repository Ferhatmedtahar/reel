import type { LocalToolDeclaration } from '../mcp/mcp.service.ts';

/**
 * The model port. Its message shape follows Gemini's `contents` / `parts`; another provider would adapt to it.
 * The service keeps the model's parts exactly as returned between rounds (Gemini needs its thought signatures
 * back on function calls).
 */
export interface ModelPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  /** The provider's own block, kept so it can be sent back unchanged (Claude thinking and tool_use blocks). */
  opaque?: unknown;
  inlineData?: { mimeType: string; data: string };
  functionCall?: { id?: string; name?: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name?: string; response?: Record<string, unknown> };
}

export interface ModelContent {
  role: 'user' | 'model';
  parts: ModelPart[];
}

export interface ModelRoundInput {
  apiKey: string;
  model: string;
  system: string;
  contents: ModelContent[];
  tools: LocalToolDeclaration[];
  signal: AbortSignal;
  /** Called with each piece of visible answer text as it streams in. */
  onText: (text: string) => void;
  /** Called with each piece of the model's thought summary, when the model shares one. */
  onThought?: (text: string) => void;
}

export interface ModelRoundResult {
  /** Every part the model returned this round, in order (text, thoughts, function calls). */
  parts: ModelPart[];
}

/** A failure whose message is safe to show the admin. The provider's own error text never leaves the server. */
export class ModelError extends Error {}

export interface AssistantModelPort {
  round(input: ModelRoundInput): Promise<ModelRoundResult>;
}
