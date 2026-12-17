import { describe, expect, it } from 'vite-plus/test';
import Anthropic from '@anthropic-ai/sdk';
import { fromClaudeContent, safeMessage, toClaudeMessages } from './assistant.claude.ts';

describe('claude message conversion', () => {
  it('maps text, images and tool results from the port shape', () => {
    const out = toClaudeMessages([
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType: 'image/png', data: 'AAAA' } },
          { text: 'What is wrong?' },
        ],
      },
      {
        role: 'user',
        parts: [
          { functionResponse: { id: 'tu_1', name: 'list_issues', response: { output: '[1]' } } },
          { functionResponse: { id: 'tu_2', name: 'get_issue', response: { error: 'Nope' } } },
        ],
      },
    ]);
    expect(out[0]).toEqual({
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } },
        { type: 'text', text: 'What is wrong?' },
      ],
    });
    expect(out[1]!.content).toEqual([
      { type: 'tool_result', tool_use_id: 'tu_1', content: '[1]' },
      { type: 'tool_result', tool_use_id: 'tu_2', content: 'Nope', is_error: true },
    ]);
  });

  it('sends the model blocks back unchanged, thinking signature included', () => {
    const thinking = { type: 'thinking', thinking: 'Looking', signature: 'sig-abc' };
    const toolUse = { type: 'tool_use', id: 'tu_1', name: 'list_issues', input: { limit: 5 } };
    const parts = fromClaudeContent([
      thinking,
      { type: 'text', text: 'Let me check.', citations: null },
      toolUse,
    ] as never);
    expect(parts[0]).toMatchObject({ thought: true, text: 'Looking' });
    expect(parts[2]!.functionCall).toEqual({ id: 'tu_1', name: 'list_issues', args: { limit: 5 } });

    const back = toClaudeMessages([{ role: 'model', parts }]);
    expect(back[0]!.role).toBe('assistant');
    expect((back[0]!.content as unknown[])[0]).toBe(thinking);
    expect((back[0]!.content as unknown[])[2]).toBe(toolUse);
  });

  it('turns plain stored history into text blocks', () => {
    const out = toClaudeMessages([
      { role: 'user', parts: [{ text: 'one' }] },
      { role: 'model', parts: [{ text: 'answer' }] },
    ]);
    expect(out).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'one' }] },
      { role: 'assistant', content: [{ type: 'text', text: 'answer' }] },
    ]);
  });
});

describe('claude error messages', () => {
  it('names an empty balance instead of blaming the model id', () => {
    const err = new Anthropic.BadRequestError(
      400,
      {
        type: 'error',
        error: {
          type: 'invalid_request_error',
          message: 'Your credit balance is too low to access the Anthropic API.',
        },
      },
      'Your credit balance is too low to access the Anthropic API.',
      new Headers(),
    );
    expect(safeMessage(err)).toMatch(/no credit left/);
    expect(safeMessage(new Error('boom'))).toBe('Could not reach Anthropic.');
  });
});
