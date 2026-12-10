import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { json, loggedIn, type Harness } from '../../testing/harness.ts';

let h: Harness;
beforeEach(async () => {
  h = await loggedIn();
});
afterEach(() => h.close());

describe('preferences', () => {
  it('starts empty, then saves and returns each key', async () => {
    expect(await json(await h.get('/api/preferences'))).toEqual({});

    expect((await h.put('/api/preferences/theme', { value: 'dark' })).status).toBe(200);
    expect((await h.put('/api/preferences/anonymize_view', { value: true })).status).toBe(200);
    expect((await h.put('/api/preferences/default_range', { value: '30d' })).status).toBe(200);
    expect((await h.put('/api/preferences/sidebar', { value: 'collapsed' })).status).toBe(200);
    const table = {
      sessions: { columns: ['user', 'route'], sort: { by: 'started', dir: 'desc' } },
    };
    expect((await h.put('/api/preferences/table_columns', { value: table })).status).toBe(200);

    expect(await json(await h.get('/api/preferences'))).toEqual({
      theme: 'dark',
      anonymize_view: true,
      default_range: '30d',
      sidebar: 'collapsed',
      table_columns: table,
    });
  });

  it('saves the brand accent and rejects an unknown one', async () => {
    expect((await h.put('/api/preferences/accent', { value: 'green' })).status).toBe(200);
    expect(await json(await h.get('/api/preferences'))).toEqual({ accent: 'green' });
    expect((await h.put('/api/preferences/accent', { value: 'magenta' })).status).toBe(400);
    expect(await json(await h.get('/api/preferences'))).toEqual({ accent: 'green' });
  });

  it('overwrites instead of duplicating', async () => {
    await h.put('/api/preferences/theme', { value: 'dark' });
    await h.put('/api/preferences/theme', { value: 'light' });
    expect(await json(await h.get('/api/preferences'))).toEqual({ theme: 'light' });
  });

  it('rejects a value of the wrong type for the key', async () => {
    const res = await h.put('/api/preferences/theme', { value: 'purple' });
    expect(res.status).toBe(400);
    expect(await json(res)).toMatchObject({ error: { code: 'validation_failed' } });
    expect((await h.put('/api/preferences/anonymize_view', { value: 'yes' })).status).toBe(400);
  });

  it('rejects unknown keys so the table cannot be used as free storage', async () => {
    expect((await h.put('/api/preferences/anything', { value: 1 })).status).toBe(400);
  });
});
