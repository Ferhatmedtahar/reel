import type { Page, PageQuery } from '@app/shared';

export interface DemoSession {
  id: string;
  user: string;
  route: string;
  durationSec: number;
  errors: number;
  startedAt: number;
}

export type DemoMode = 'normal' | 'loading' | 'empty' | 'error' | 'idle';

const TOTAL = 1000;
const ROUTES = ['/', '/courses', '/courses/:id', '/settings', '/checkout'];
const BASE = Date.UTC(2026, 11, 1);

const row = (i: number): DemoSession => ({
  id: `s_${String(i).padStart(4, '0')}`,
  user: `user-${(i * 7919) % 211}`,
  route: ROUTES[i % ROUTES.length] ?? '/',
  durationSec: 20 + ((i * 37) % 900),
  errors: i % 13 === 0 ? 1 + (i % 3) : 0,
  startedAt: BASE + i * 61_000,
});

/** Stand-in for GET /api/sessions until M1. Same shape: { items, nextCursor }. Cursor is opaque. */
export async function fetchDemoSessions(
  { cursor, limit }: PageQuery,
  mode: DemoMode,
  signal?: AbortSignal,
): Promise<Page<DemoSession>> {
  if (mode === 'loading') {
    await new Promise<never>((_, reject) =>
      signal?.addEventListener('abort', () => reject(signal.reason)),
    );
  }
  await new Promise((r) => setTimeout(r, 350));
  if (mode === 'error') throw new Error('The server did not answer. This is a simulated failure.');
  if (mode === 'empty') return { items: [], nextCursor: null };

  const offset = cursor ? Number(atob(cursor)) : 0;
  const end = Math.min(offset + limit, TOTAL);
  return {
    items: Array.from({ length: end - offset }, (_, k) => row(offset + k)),
    nextCursor: end < TOTAL ? btoa(String(end)) : null,
  };
}
