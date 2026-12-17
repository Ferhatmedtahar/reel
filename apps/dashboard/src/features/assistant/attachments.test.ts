import { describe, expect, it } from 'vite-plus/test';
import { fitWithin, textTypeOf } from './attachments.ts';

describe('attachments', () => {
  it('maps text extensions and refuses the rest', () => {
    expect(textTypeOf('app.LOG')).toBe('text/plain');
    expect(textTypeOf('notes.txt')).toBe('text/plain');
    expect(textTypeOf('trace.json')).toBe('application/json');
    expect(textTypeOf('evil.html')).toBeNull();
    expect(textTypeOf('page.svg')).toBeNull();
    expect(textTypeOf('json')).toBeNull();
  });

  it('scales the long side down to the limit, never up', () => {
    expect(fitWithin(4096, 2048, 2048)).toEqual({ w: 2048, h: 1024 });
    expect(fitWithin(1000, 3000, 2048)).toEqual({ w: 683, h: 2048 });
    expect(fitWithin(800, 600, 2048)).toEqual({ w: 800, h: 600 });
  });
});
