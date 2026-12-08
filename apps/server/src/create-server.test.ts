import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { Config, loadConfig } from './config/config.ts';
import { override } from './core/index.ts';
import { createServer } from './create-server.ts';

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'app-test-'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>t</title>');
  writeFileSync(join(dir, 'sdk.js'), 'var AppWeb={};');
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function server() {
  const config = loadConfig({
    PUBLIC_URL: 'https://analytics.example.com',
    ADMIN_PASSWORD: 'correct-horse',
    SESSION_SECRET: 'a-long-enough-secret',
    DATA_DIR: dir,
    PUBLIC_DIR: dir,
    LOG_LEVEL: 'silent',
  });
  return createServer({ overrides: [override(Config, config)] }).app;
}

describe('server', () => {
  it('GET /health is ok when the data dir is writable', async () => {
    const res = await server().request('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'ok', checks: { disk: true } });
  });

  it('sets a strict CSP on responses', async () => {
    const res = await server().request('/health');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('unknown /api path is a JSON 404, not the dashboard', async () => {
    const res = await server().request('/api/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: 'not_found', message: 'Not found' } });
  });

  it('serves the dashboard index for client-side routes', async () => {
    const res = await server().request('/sessions/42');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<title>t</title>');
  });

  it('hands out the SDK script as JavaScript, not as the dashboard page', async () => {
    const res = await server().request('/sdk.js');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('javascript');
    expect(await res.text()).toBe('var AppWeb={};');
  });
});
