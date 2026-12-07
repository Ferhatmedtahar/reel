import type { Page, ReplayMark } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { insertSession, json, loggedIn, type Harness } from '../../testing/harness.ts';

let h: Harness;
let s1: string;
let s2: string;
beforeEach(async () => {
  h = await loggedIn();
  const p = (await json<{ id: string }>(await h.post('/api/projects', { name: 'P' }))).id;
  s1 = insertSession(h, p, 1);
  s2 = insertSession(h, p, 2);
});
afterEach(() => h.close());

describe('replay marks', () => {
  it('creates, lists in timeline order, edits and deletes', async () => {
    const late = await h.post(`/api/sessions/${s1}/marks`, { offsetMs: 9000, note: 'second' });
    expect(late.status).toBe(201);
    await h.post(`/api/sessions/${s1}/marks`, { offsetMs: 1500, note: 'first' });

    const list = await json<Page<ReplayMark>>(await h.get(`/api/sessions/${s1}/marks`));
    expect(list.items.map((m) => m.note)).toEqual(['first', 'second']);

    const m = await json<ReplayMark>(late);
    const patched = await h.patch(`/api/sessions/${s1}/marks/${m.id}`, { note: 'edited' });
    expect(await json<ReplayMark>(patched)).toMatchObject({ note: 'edited', offsetMs: 9000 });

    expect((await h.del(`/api/sessions/${s1}/marks/${m.id}`)).status).toBe(204);
    expect(
      (await json<Page<ReplayMark>>(await h.get(`/api/sessions/${s1}/marks`))).items,
    ).toHaveLength(1);
  });

  it('validates offset and note', async () => {
    expect((await h.post(`/api/sessions/${s1}/marks`, { offsetMs: -1, note: 'x' })).status).toBe(
      400,
    );
    expect((await h.post(`/api/sessions/${s1}/marks`, { offsetMs: 1.5, note: 'x' })).status).toBe(
      400,
    );
    expect((await h.post(`/api/sessions/${s1}/marks`, { offsetMs: 1, note: ' ' })).status).toBe(
      400,
    );
  });

  it('a mark is only reachable through its own session', async () => {
    const m = await json<ReplayMark>(
      await h.post(`/api/sessions/${s1}/marks`, { offsetMs: 1, note: 'x' }),
    );
    expect((await h.patch(`/api/sessions/${s2}/marks/${m.id}`, { note: 'hijack' })).status).toBe(
      404,
    );
    expect((await h.del(`/api/sessions/${s2}/marks/${m.id}`)).status).toBe(404);
    expect((await json<Page<ReplayMark>>(await h.get(`/api/sessions/${s2}/marks`))).items).toEqual(
      [],
    );
  });

  it('unknown session is 404', async () => {
    expect((await h.get('/api/sessions/nope/marks')).status).toBe(404);
    expect((await h.post('/api/sessions/nope/marks', { offsetMs: 1, note: 'x' })).status).toBe(404);
  });
});
