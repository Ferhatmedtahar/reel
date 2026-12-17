import { ApiError, GoogleGenAI, ThinkingLevel, type Content } from '@google/genai';
import { LoggerProvider } from '../../common/logger.ts';
import type { Inject } from '../../core/index.ts';
import {
  ModelError,
  type ModelPart,
  type ModelRoundInput,
  type ModelRoundResult,
} from './assistant.model-types.ts';

const MAX_OUTPUT_TOKENS = 8192;
/** A round fails when nothing arrives for this long... */
const IDLE_TIMEOUT_MS = 45_000;
/** ...or when it runs longer than this in total. */
const ROUND_TIMEOUT_MS = 240_000;
/** Transient provider errors are retried once, only before anything was streamed. */
const RETRY_DELAY_MS = 1500;

function safeMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 400)
      return 'Gemini rejected the request. Check the API key and the model id.';
    if (err.status === 401 || err.status === 403) return 'Gemini refused the API key.';
    if (err.status === 404) return 'That model is not available for this API key.';
    if (err.status === 429) return 'Gemini quota or rate limit reached. Try again later.';
    if (err.status >= 500)
      return 'Gemini is overloaded or having trouble right now. Try again in a moment, or pick another model.';
  }
  return 'Could not reach Gemini.';
}

const transient = (err: unknown) =>
  err instanceof ApiError && (err.status === 500 || err.status === 503 || err.status === 504);

/** Gemini through `@google/genai`. A fresh client per round: the key may change in Settings at any time. */
export function makeGeminiRound(
  inject: Inject,
): (input: ModelRoundInput) => Promise<ModelRoundResult> {
  const logger = inject(LoggerProvider);

  async function attempt(
    input: ModelRoundInput,
    parts: ModelPart[],
    lowThinking: boolean,
  ): Promise<void> {
    const ai = new GoogleGenAI({ apiKey: input.apiKey });
    const t0 = Date.now();
    let chunks = 0;
    let firstMs: number | null = null;
    const idle = new AbortController();
    let idleTimer = setTimeout(() => idle.abort(), IDLE_TIMEOUT_MS);
    const total = AbortSignal.timeout(ROUND_TIMEOUT_MS);
    const signal = AbortSignal.any([input.signal, idle.signal, total]);
    try {
      const stream = await ai.models.generateContentStream({
        model: input.model,
        contents: input.contents as Content[],
        config: {
          systemInstruction: input.system,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          abortSignal: signal,
          // Thought summaries stream to the dashboard so the admin sees the model work.
          // A chat answer does not need the model's deepest reasoning: LOW keeps replies in seconds, not minutes.
          thinkingConfig: lowThinking
            ? { includeThoughts: true, thinkingLevel: ThinkingLevel.LOW }
            : { includeThoughts: true },
          tools: input.tools.length
            ? [
                {
                  functionDeclarations: input.tools.map((t) => ({
                    name: t.name,
                    description: t.description,
                    parametersJsonSchema: t.parameters,
                  })),
                },
              ]
            : undefined,
        },
      });
      for await (const chunk of stream) {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => idle.abort(), IDLE_TIMEOUT_MS);
        chunks++;
        firstMs ??= Date.now() - t0;
        for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
          const p = part as ModelPart;
          if (typeof p.text === 'string' && p.text) {
            if (p.thought) input.onThought?.(p.text);
            else input.onText(p.text);
          }
          parts.push(p);
        }
      }
      logger.info(
        { model: input.model, firstChunkMs: firstMs, totalMs: Date.now() - t0, chunks },
        'assistant model round done',
      );
    } catch (err) {
      if (input.signal.aborted) throw err;
      if (idle.signal.aborted || total.aborted) {
        logger.warn(
          { model: input.model, afterMs: Date.now() - t0, chunks, contents: input.contents.length },
          'assistant model round timed out',
        );
        throw new ModelError('Gemini took too long to answer. Try again, or pick a faster model.');
      }
      throw err;
    } finally {
      clearTimeout(idleTimer);
    }
  }

  return async function round(input) {
    let lowThinking = true;
    for (let tryNo = 1; ; tryNo++) {
      const parts: ModelPart[] = [];
      try {
        await attempt(input, parts, lowThinking);
        return { parts };
      } catch (err) {
        if (err instanceof ModelError || input.signal.aborted) throw err;
        // Server log only: the provider's message names the cause (overloaded, bad schema...).
        logger.warn(
          {
            status: err instanceof ApiError ? err.status : undefined,
            name: (err as Error).name,
            detail: String((err as Error).message ?? '').slice(0, 300),
            model: input.model,
            tryNo,
          },
          'assistant model call failed',
        );
        // A model that does not accept a thinking level: try once more with its own default.
        if (lowThinking && err instanceof ApiError && err.status === 400 && parts.length === 0) {
          lowThinking = false;
          continue;
        }
        if (tryNo <= 2 && parts.length === 0 && transient(err)) {
          await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
          if (input.signal.aborted) throw err;
          continue;
        }
        throw new ModelError(safeMessage(err));
      }
    }
  };
}
