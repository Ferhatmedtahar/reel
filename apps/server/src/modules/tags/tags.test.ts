import type { Page, Tag } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { insertSession, json, loggedIn, type Harness } from '../../testing/harness.ts';

let h: Harness;
beforeEach(async () => {
  h = await loggedIn();
});
afterEach(() => h.close());

const project = async (name = 'P') =>
  (await json<{ id: string }>(await h.post('/api/projects', { name }))).id;
const tag = async (projectId: string, name: string) =>
  json<Tag>(await h.post(`/api/projects/${projectId}/tags`, { name }));

describe('project tags', () => {
  it('creates, lists with a cursor, and deletes', async () => {
    const p = await project();
    for (const n of ['a', 'b', 'c'])
      expect((await h.post(`/api/projects/${p}/tags`, { name: n })).status).toBe(201);

    const first = await json<Page<Tag>>(await h.get(`/api/projects/${p}/tags?limit=2`));
    expect(first.items).toHaveLength(2);
    const second = await json<Page<Tag>>(
      await h.get(`/api/projects/${p}/tags?limit=2&cursor=${first.nextCursor}`),
    );
    expect(second.items).toHaveLength(1);

    expect((await h.del(`/api/projects/${p}/tags/${first.items[0]!.id}`)).status).toBe(204);
    expect((await h.del(`/api/projects/${p}/tags/${first.items[0]!.id}`)).status).toBe(404);
  });

  it('duplicate name in a project is 409; the same name in another project is fine', async () => {
    const [a, b] = [await project('A'), await project('B')];
    expect((await h.post(`/api/projects/${a}/tags`, { name: 'vip' })).status).toBe(201);
    expect((await h.post(`/api/projects/${a}/tags`, { name: 'vip' })).status).toBe(409);
    expect((await h.post(`/api/projects/${b}/tags`, { name: 'vip' })).status).toBe(201);
  });

  it('unknown project is 404 and an empty name is 400', async () => {
    expect((await h.post('/api/projects/nope/tags', { name: 'x' })).status).toBe(404);
    const p = await project();
    expect((await h.post(`/api/projects/${p}/tags`, { name: '  ' })).status).toBe(400);
  });
});

describe('session tags', () => {
  it('attaches, lists and detaches; attaching twice is harmless', async () => {
    const p = await project();
    const s = insertSession(h, p);
    const t = await tag(p, 'bug');

    expect((await h.put(`/api/sessions/${s}/tags/${t.id}`)).status).toBe(204);
    expect((await h.put(`/api/sessions/${s}/tags/${t.id}`)).status).toBe(204);
    const list = await json<Page<Tag>>(await h.get(`/api/sessions/${s}/tags`));
    expect(list.items.map((x) => x.name)).toEqual(['bug']);

    expect((await h.del(`/api/sessions/${s}/tags/${t.id}`)).status).toBe(204);
    expect((await json<Page<Tag>>(await h.get(`/api/sessions/${s}/tags`))).items).toEqual([]);
  });

  it('cannot attach a tag from another project', async () => {
    const [a, b] = [await project('A'), await project('B')];
    const s = insertSession(h, a);
    const foreign = await tag(b, 'x');
    expect((await h.put(`/api/sessions/${s}/tags/${foreign.id}`)).status).toBe(404);
  });

  it('unknown session is 404', async () => {
    const p = await project();
    const t = await tag(p, 'x');
    expect((await h.put(`/api/sessions/nope/tags/${t.id}`)).status).toBe(404);
    expect((await h.get('/api/sessions/nope/tags')).status).toBe(404);
  });

  it('deleting a tag removes it from sessions', async () => {
    const p = await project();
    const s = insertSession(h, p);
    const t = await tag(p, 'bug');
    await h.put(`/api/sessions/${s}/tags/${t.id}`);
    await h.del(`/api/projects/${p}/tags/${t.id}`);
    expect((await json<Page<Tag>>(await h.get(`/api/sessions/${s}/tags`))).items).toEqual([]);
  });
});
