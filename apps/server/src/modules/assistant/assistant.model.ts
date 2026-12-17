import { providerOfModel } from '@app/shared';
import { defineProvider } from '../../core/index.ts';
import { makeClaudeRound } from './assistant.claude.ts';
import { makeGeminiRound } from './assistant.gemini.ts';
import type { AssistantModelPort } from './assistant.model-types.ts';

export * from './assistant.model-types.ts';

/**
 * The model port the service talks to. Routes each round to the provider that serves the model id
 * (`claude-*` to Anthropic, the rest to Gemini). Tests replace this whole provider with a fake.
 */
export const AssistantModel = defineProvider<AssistantModelPort>('AssistantModel', (inject) => {
  const gemini = makeGeminiRound(inject);
  const claude = makeClaudeRound(inject);
  return {
    round: (input) =>
      providerOfModel(input.model) === 'anthropic' ? claude(input) : gemini(input),
  };
});
