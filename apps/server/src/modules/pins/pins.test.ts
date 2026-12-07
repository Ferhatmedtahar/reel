import type { Page, Pin } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { json, loggedIn, type Harness } from '../../testing/harness.ts';

let h: Harness;
beforeEach(async () => {
  h = await loggedIn();
});
afterEach(() => h.close());

const pin = async (kind: string, refId: string, note?: string) =>
  h.post('/api/pins', { kind, refId, ...(note === undefined ? {} : { note }) });

describe('pins', () => {
  it('creates, lists, updates the note and deletes', async () => {
    const created = await pin('route', '/courses/:id', 'check this');
    expect(created.status).toBe(201);
    const p = await json<Pin>(created);
    expect(p).toMatchObject({ kind: 'route', refId: '/courses/:id', note: 'check this' });

    expect((await json<Page<Pin>>(await h.get('/api/pins'))).items).toHaveLength(1);

    const patched = await h.patch(`/api/pins/${p.id}`, { note: 'fixed' });
    expect(await json<Pin>(patched)).toMatchObject({ note: 'fixed' });

    expect((await h.del(`/api/pins/${p.id}`)).status).toBe(204);
    expect((await json<Page<Pin>>(await h.get('/api/pins'))).items).toHaveLength(0);
    expect((await h.del(`/api/pins/${p.id}`)).status).toBe(404);
  });

  it('pinning the same thing twice is 409', async () => {
    expect((await pin('user', 'u_1')).status).toBe(201);
    expect((await pin('user', 'u_1')).status).toBe(409);
    expect((await pin('session', 'u_1')).status).toBe(201); // same ref, different kind is fine
  });

  it('rejects an unknown kind', async () => {
    expect((await pin('banana', 'x')).status).toBe(400);
  });

  it('filters by kind and pages with a cursor', async () => {
    for (let i = 0; i < 3; i++) await pin('session', `s${i}`);
    await pin('issue', 'i1');

    const issues = await json<Page<Pin>>(await h.get('/api/pins?kind=issue'));
    expect(issues.items.map((x) => x.refId)).toEqual(['i1']);

    const first = await json<Page<Pin>>(await h.get('/api/pins?kind=session&limit=2'));
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();
    const second = await json<Page<Pin>>(
      await h.get(`/api/pins?kind=session&limit=2&cursor=${first.nextCursor}`),
    );
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
  });
});
