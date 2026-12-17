import Anthropic from '@anthropic-ai/sdk';
import type {
  BetaContentBlock,
  BetaContentBlockParam,
  BetaMessageParam,
  BetaTool,
  BetaToolUnion,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';
import type { Inject } from '../../core/index.ts';
import { LoggerProvider } from '../../common/logger.ts';
import {
  ModelError,
  type ModelContent,
  type ModelPart,
  type ModelRoundInput,
  type ModelRoundResult,
} from './assistant.model-types.ts';

/** A chat answer is short; thinking and tool arguments share this budget. Streaming, so no HTTP timeout risk. */
const MAX_TOKENS = 16_000;
const IDLE_TIMEOUT_MS = 60_000;
const ROUND_TIMEOUT_MS = 300_000;
const RETRY_DELAY_MS = 1500;

/**
 * Port contents (Gemini-shaped) to Claude messages. Blocks Claude returned earlier travel in `opaque` and go
 * back unchanged: thinking blocks carry signatures and must not be edited or dropped inside a tool loop.
 */
export function toClaudeMessages(contents: ModelContent[]): BetaMessageParam[] {
  return contents.map((c): BetaMessageParam => {
    const blocks: BetaContentBlockParam[] = [];
    for (const p of c.parts) {
      if (p.opaque) {
        blocks.push(p.opaque as BetaContentBlockParam);
      } else if (p.functionResponse) {
        const r = p.functionResponse.response ?? {};
        const isError = 'error' in r;
        blocks.push({
          type: 'tool_result',
          tool_use_id: p.functionResponse.id ?? '',
          content: String(isError ? r.error : (r.output ?? '')),
          ...(isError ? { is_error: true } : {}),
        });
      } else if (p.inlineData) {
        blocks.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: p.inlineData.mimeType as 'image/png' | 'image/jpeg' | 'image/webp',
            data: p.inlineData.data,
          },
        });
      } else if (p.text && !p.thought) {
        blocks.push({ type: 'text', text: p.text });
      }
    }
    return { role: c.role === 'model' ? 'assistant' : 'user', content: blocks };
  });
}

/** Claude's answer blocks as port parts, each keeping its own block for the next request. */
export function fromClaudeContent(content: BetaContentBlock[]): ModelPart[] {
  const parts: ModelPart[] = [];
  for (const b of content) {
    if (b.type === 'text') parts.push({ text: b.text, opaque: b });
    else if (b.type === 'thinking') parts.push({ text: b.thinking, thought: true, opaque: b });
    else if (b.type === 'tool_use') {
      parts.push({
        functionCall: { id: b.id, name: b.name, args: (b.input ?? {}) as Record<string, unknown> },
        opaque: b,
      });
    } else parts.push({ opaque: b });
  }
  return parts;
}

export function safeMessage(err: unknown): string {
  if (err instanceof Anthropic.APIError) {
    // An empty balance comes back as a plain 400 whose message names the credit balance.
    if (/credit balance/i.test(err.message ?? '')) {
      return 'The Anthropic account has no credit left. Add credit at console.anthropic.com → Settings → Billing.';
    }
    if (err.status === 401) return 'Anthropic refused the API key.';
    if (err.status === 402) return 'The Anthropic account has no credit left.';
    if (err.status === 403) return 'This Anthropic key may not use that model.';
    if (err.status === 404) return 'That Claude model is not available for this API key.';
    if (err.status === 400) return 'Anthropic rejected the request. Check the model id.';
    if (err.status === 429) return 'Anthropic rate limit reached. Try again in a moment.';
    if (err.status === 529 || (err.status ?? 0) >= 500) {
      return 'Anthropic is overloaded right now. Try again in a moment, or pick another model.';
    }
  }
  return 'Could not reach Anthropic.';
}

const transient = (err: unknown) =>
  err instanceof Anthropic.APIError &&
  (err.status === 529 || err.status === 500 || err.status === 503);

/** Claude through `@anthropic-ai/sdk`. A fresh client per round: the key may change in Settings at any time. */
export function makeClaudeRound(
  inject: Inject,
): (input: ModelRoundInput) => Promise<ModelRoundResult> {
  const logger = inject(LoggerProvider);

  async function attempt(input: ModelRoundInput): Promise<ModelPart[]> {
    // The SDK already retries 429 and 5xx twice; one layer of retries is enough.
    const client = new Anthropic({ apiKey: input.apiKey, maxRetries: 1 });
    const t0 = Date.now();
    let firstMs: number | null = null;
    const idle = new AbortController();
    let idleTimer = setTimeout(() => idle.abort(), IDLE_TIMEOUT_MS);
    const bump = () => {
      firstMs ??= Date.now() - t0;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => idle.abort(), IDLE_TIMEOUT_MS);
    };
    const total = AbortSignal.timeout(ROUND_TIMEOUT_MS);
    const signal = AbortSignal.any([input.signal, idle.signal, total]);
    try {
      const stream = client.beta.messages.stream(
        {
          model: input.model,
          max_tokens: MAX_TOKENS,
          system: input.system,
          messages: toClaudeMessages(input.contents),
          // Adaptive thinking is the only mode on current models. `summarized` returns the readable summary
          // the dashboard shows; the default is an empty string.
          thinking: { type: 'adaptive', display: 'summarized' },
          // `medium` keeps a chat answer in seconds. (Opus 5.5's own default; Sonnet 5.5 defaults to `high`.)
          output_config: { effort: 'medium' },
          tools: input.tools.map((t): BetaToolUnion => ({
            name: t.name,
            description: t.description,
            input_schema: t.parameters as BetaTool['input_schema'],
          })),
          // On a policy decline the API retries on a substitute model server-side. Models without
          // fallbacks simply run alone.
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
        },
        { signal },
      );
      stream.on('streamEvent', () => bump());
      stream.on('text', (delta) => input.onText(delta));
      stream.on('thinking', (delta) => input.onThought?.(delta));
      const message = await stream.finalMessage();
      logger.info(
        {
          model: input.model,
          firstChunkMs: firstMs,
          totalMs: Date.now() - t0,
          stop: message.stop_reason,
          inTokens: message.usage.input_tokens,
          outTokens: message.usage.output_tokens,
        },
        'assistant model round done',
      );
      // A refusal can cut a tool_use off mid-input: never run that turn's tools.
      if (message.stop_reason === 'refusal') {
        throw new ModelError('Claude declined to answer this request. Try rephrasing it.');
      }
      if (
        message.stop_reason === 'max_tokens' &&
        message.content.some((b) => b.type === 'tool_use')
      ) {
        throw new ModelError('The answer was cut off mid-step. Ask a narrower question.');
      }
      return fromClaudeContent(message.content);
    } catch (err) {
      if (input.signal.aborted || err instanceof ModelError) throw err;
      if (idle.signal.aborted || total.aborted) {
        logger.warn(
          { model: input.model, afterMs: Date.now() - t0, contents: input.contents.length },
          'assistant model round timed out',
        );
        throw new ModelError('Claude took too long to answer. Try again, or pick a faster model.');
      }
      throw err;
    } finally {
      clearTimeout(idleTimer);
    }
  }

  return async function round(input) {
    for (let tryNo = 1; ; tryNo++) {
      try {
        return { parts: await attempt(input) };
      } catch (err) {
        if (err instanceof ModelError || input.signal.aborted) throw err;
        // Server log only: the provider's message names the cause. Never the request.
        logger.warn(
          {
            status: err instanceof Anthropic.APIError ? err.status : undefined,
            name: (err as Error).name,
            detail: String((err as Error).message ?? '').slice(0, 300),
            model: input.model,
            tryNo,
          },
          'assistant model call failed',
        );
        if (tryNo === 1 && transient(err)) {
          await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
          if (input.signal.aborted) throw err;
          continue;
        }
        throw new ModelError(safeMessage(err));
      }
    }
  };
}
