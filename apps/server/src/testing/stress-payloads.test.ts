import { gzipSync } from 'node:zlib';
import type { CreatedProject, ReplayManifest } from '@app/shared';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
  eventBatch,
  replayChunk,
  replayFirstChunk,
  rng,
  sessionId,
  UA,
} from '../../../../docker/stress/payloads.mjs';
import { json, makeHarness, type Harness } from './harness.ts';

/** The stress kit (docker/stress) must send what the real SDK sends, or its numbers measure rejections. */
describe('stress kit payloads', () => {
  let h: Harness;
  afterEach(() => h?.close());

  it('are all accepted and stored', async () => {
    h = makeHarness({ env: { TRUST_PROXY: 'true' } });
    await h.login();
    const project = await json<CreatedProject>(await h.post('/api/projects', { name: 'Stress' }));
    const rand = rng(42);
    const headers = (gzip: boolean) => ({
      'content-type': 'application/json',
      'x-project-key': project.publicKey,
      'user-agent': UA,
      'x-forwarded-for': '10.0.0.1',
      ...(gzip ? { 'content-encoding': 'gzip' } : {}),
    });
    const session = sessionId(1, 1);

    for (let n = 0; n < 5; n++) {
      const res = await h.app.request('/v1/e', {
        method: 'POST',
        headers: headers(false),
        body: JSON.stringify(eventBatch({ visitor: 1, session, n, rand })),
      });
      expect(res.status, await res.clone().text()).toBe(202);

      const chunk =
        n === 0
          ? replayFirstChunk({ visitor: 1, session, rand })
          : replayChunk({ visitor: 1, session, seq: n, rand });
      const replay = await h.app.request('/v1/r', {
        method: 'POST',
        headers: headers(true),
        body: gzipSync(JSON.stringify(chunk)),
      });
      expect(replay.status, await replay.clone().text()).toBe(202);
    }

    const first = JSON.stringify(replayFirstChunk({ visitor: 2, session: sessionId(2, 1), rand }));
    expect(first.length).toBeGreaterThan(100_000); // a realistic full snapshot, not a toy one

    const manifest = await json<ReplayManifest>(
      await h.get(`/api/sessions/${project.id}:${session}/replay`),
    );
    expect(manifest.chunks.length).toBe(5);
  });
});
