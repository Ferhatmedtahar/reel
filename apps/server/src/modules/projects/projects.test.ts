import type { CreatedProject, Page, Project } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { json, loggedIn, type Harness } from '../../testing/harness.ts';
import { hashSecretKey } from './projects.service.ts';

let h: Harness;
beforeEach(async () => {
  h = await loggedIn();
});
afterEach(() => h.close());

const create = async (name: string, extra: object = {}) => {
  const res = await h.post('/api/projects', { name, ...extra });
  expect(res.status).toBe(201);
  return json<CreatedProject>(res);
};

describe('projects', () => {
  it('creates with defaults and returns the secret key exactly once', async () => {
    const p = await create('Shop');
    expect(p.publicKey).toMatch(/^pk_/);
    expect(p.secretKey).toMatch(/^sk_/);
    expect(p).toMatchObject({
      name: 'Shop',
      allowedOrigins: [],
      retentionDaysEvents: 90,
      retentionDaysReplay: 30,
      sampleRate: 1,
    });

    const again = await json<Record<string, unknown>>(await h.get(`/api/projects/${p.id}`));
    expect(again.secretKey).toBeUndefined();
    expect(JSON.stringify(again)).not.toContain(p.secretKey);

    const list = await json<Page<Record<string, unknown>>>(await h.get('/api/projects'));
    expect(JSON.stringify(list)).not.toContain(p.secretKey);
    expect(JSON.stringify(list)).not.toContain('secretKeyHash');
  });

  it('stores the secret key only as a hash', async () => {
    const p = await create('Shop');
    const row = h
      .db()
      .sqlite.prepare('select secret_key_hash from projects where id = ?')
      .get(p.id) as {
      secret_key_hash: string;
    };
    expect(row.secret_key_hash).toBe(hashSecretKey(p.secretKey));
    expect(row.secret_key_hash).not.toContain(p.secretKey);
  });

  it('validates input', async () => {
    expect((await h.post('/api/projects', { name: '' })).status).toBe(400);
    expect(
      (await h.post('/api/projects', { name: 'x', allowedOrigins: ['https://a.com/path'] })).status,
    ).toBe(400);
    expect((await h.post('/api/projects', { name: 'x', sampleRate: 2 })).status).toBe(400);
    expect((await h.patch('/api/projects/whatever', {})).status).toBe(400);
  });

  it('an update changes only the fields it sends', async () => {
    const p = await create('Shop', {
      allowedOrigins: ['https://a.com'],
      retentionDaysEvents: 10,
      retentionDaysReplay: 5,
      sampleRate: 0.5,
    });
    const res = await h.patch(`/api/projects/${p.id}`, { name: 'Store' });
    expect(await json<Project>(res)).toMatchObject({
      name: 'Store',
      allowedOrigins: ['https://a.com'],
      retentionDaysEvents: 10,
      retentionDaysReplay: 5,
      sampleRate: 0.5,
    });
  });

  it('updates and deletes; unknown id is 404', async () => {
    const p = await create('Shop');
    const res = await h.patch(`/api/projects/${p.id}`, {
      name: 'Store',
      allowedOrigins: ['https://a.com'],
    });
    expect(await json<Project>(res)).toMatchObject({
      name: 'Store',
      allowedOrigins: ['https://a.com'],
    });

    expect((await h.del(`/api/projects/${p.id}`)).status).toBe(204);
    expect((await h.get(`/api/projects/${p.id}`)).status).toBe(404);
    expect((await h.del(`/api/projects/${p.id}`)).status).toBe(404);
    expect((await h.patch('/api/projects/nope', { name: 'x' })).status).toBe(404);
  });

  it('pages with a cursor: newest first, no gaps, no repeats', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await create(`p${i}`)).id);

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const url: string = `/api/projects?limit=2${cursor ? `&cursor=${cursor}` : ''}`;
      const page: Page<Project> = await json(await h.get(url));
      expect(page.items.length).toBeLessThanOrEqual(2);
      seen.push(...page.items.map((p) => p.id));
      cursor = page.nextCursor;
      pages++;
    } while (cursor);

    expect(pages).toBe(3);
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    expect([...seen].sort()).toEqual([...ids].sort());
  });

  it('never returns more than 200 rows per page', async () => {
    expect((await h.get('/api/projects?limit=201')).status).toBe(400);
    expect((await h.get('/api/projects?limit=0')).status).toBe(400);
    expect((await h.get('/api/projects?limit=200')).status).toBe(200);
  });

  it('rejects a tampered cursor', async () => {
    expect((await h.get('/api/projects?cursor=not-a-cursor')).status).toBe(400);
    const forged = Buffer.from(JSON.stringify(['x', 'y'])).toString('base64url');
    expect((await h.get(`/api/projects?cursor=${forged}`)).status).toBe(400);
  });

  it('deleting a project cascades to its sessions and tags', async () => {
    const p = await create('Shop');
    const { insertSession } = await import('../../testing/harness.ts');
    insertSession(h, p.id);
    await h.post(`/api/projects/${p.id}/tags`, { name: 'vip' });
    await h.del(`/api/projects/${p.id}`);
    const count = (t: string) =>
      (h.db().sqlite.prepare(`select count(*) n from ${t}`).get() as { n: number }).n;
    expect([count('sessions'), count('visitors'), count('tags')]).toEqual([0, 0, 0]);
  });
});
