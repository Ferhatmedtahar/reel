import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { newId } from '../common/ids.ts';
import type { DatabaseHandle } from '../database/database.provider.ts';
import { events, projects, sessions, visitors } from '../database/schema.ts';
import { hashSecretKey } from '../modules/projects/projects.service.ts';

export const SEED_PROJECT_NAME = 'Seed Demo';

export interface SeedOptions {
  sessions?: number;
  visitors?: number;
  /** Same seed, same data. */
  seed?: number;
  now?: number;
}

export interface SeedResult {
  projectId: string;
  publicKey: string;
  visitors: number;
  sessions: number;
  events: number;
}

const ROUTES = [
  '/',
  '/courses',
  '/courses/:id',
  '/courses/:id/lesson',
  '/pricing',
  '/settings',
  '/checkout',
];
const DEVICES = ['desktop', 'desktop', 'desktop', 'mobile', 'mobile', 'tablet'];
const BROWSERS = ['Chrome', 'Chrome', 'Safari', 'Firefox', 'Edge'];
const OSES = ['Windows', 'macOS', 'Linux', 'iOS', 'Android'];
const VIEWPORTS: Record<string, [number, number]> = {
  desktop: [1440, 900],
  tablet: [820, 1180],
  mobile: [390, 844],
};
const DAY = 86_400_000;

/** Small deterministic PRNG so seeded data is reproducible in tests. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type EventRow = typeof events.$inferInsert;

function chunked<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

/** Replaces any previous seed project, then writes a fresh one. Runs in a single transaction. */
export function seedDatabase(handle: DatabaseHandle, options: SeedOptions = {}): SeedResult {
  const sessionCount = options.sessions ?? 1000;
  const visitorCount = options.visitors ?? 250;
  const now = options.now ?? Date.now();
  const rand = mulberry32(options.seed ?? 42);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;

  const { db } = handle;
  return db.transaction((tx): SeedResult => {
    tx.delete(projects).where(eq(projects.name, SEED_PROJECT_NAME)).run(); // cascades

    const projectId = newId(now);
    const publicKey = `pk_${randomBytes(18).toString('base64url')}`;
    tx.insert(projects)
      .values({
        id: projectId,
        name: SEED_PROJECT_NAME,
        publicKey,
        secretKeyHash: hashSecretKey(`sk_${randomBytes(24).toString('base64url')}`),
        allowedOrigins: [],
        createdAt: now,
      })
      .run();

    const visitorRows = Array.from({ length: visitorCount }, (_, i) => ({
      id: newId(now - i),
      projectId,
      anonId: `anon_${i}`,
      userId: i % 3 === 0 ? `user-${i}` : null,
      traits: i % 3 === 0 ? { plan: pick(['free', 'pro', 'team']) } : {},
      firstSeen: now - 30 * DAY,
      lastSeen: now - 30 * DAY,
    }));

    const sessionRows: (typeof sessions.$inferInsert)[] = [];
    const eventRows: EventRow[] = [];

    for (let s = 0; s < sessionCount; s++) {
      const visitor = visitorRows[Math.floor(rand() * visitorRows.length)]!;
      const startedAt = now - Math.floor(rand() * 30 * DAY);
      const device = pick(DEVICES);
      const [vw, vh] = VIEWPORTS[device]!;
      const sessionId = newId(startedAt);

      let ts = startedAt;
      let route = pick(ROUTES);
      const entryRoute = route;
      let pageviews = 0;
      let clicks = 0;
      let errors = 0;
      let rage = 0;
      let dead = 0;
      const push = (type: string, props: Record<string, unknown>) =>
        eventRows.push({
          id: newId(ts),
          projectId,
          sessionId,
          visitorId: visitor.id,
          type,
          ts,
          url: `https://demo.example.com${route.replace(':id', '42')}`,
          route,
          props,
        });

      const steps = 1 + Math.floor(rand() * 6);
      for (let i = 0; i < steps; i++) {
        pageviews++;
        push('pageview', {});
        const nClicks = Math.floor(rand() * 5);
        for (let c = 0; c < nClicks; c++) {
          ts += 500 + Math.floor(rand() * 4000);
          clicks++;
          push('click', {
            selector: `main > button:nth-of-type(${1 + (c % 3)})`,
            x: Math.floor(rand() * vw),
            y: Math.floor(rand() * vh),
          });
        }
        if (rand() < 0.04) {
          ts += 300;
          rage++;
          push('rage_click', { selector: 'main > button:nth-of-type(1)' });
        }
        if (rand() < 0.05) {
          ts += 200;
          dead++;
          push('dead_click', { selector: 'header > a' });
        }
        if (rand() < 0.07) {
          ts += 400;
          errors++;
          push('error', {
            message: pick([
              'TypeError: x is undefined',
              'Network request failed',
              'ChunkLoadError',
            ]),
          });
        }
        ts += 2000 + Math.floor(rand() * 20_000);
        if (i < steps - 1) route = pick(ROUTES);
      }

      const flags: string[] = [];
      if (rage > 0) flags.push('rage_clicks');
      if (dead > 0) flags.push('dead_clicks');
      sessionRows.push({
        id: sessionId,
        projectId,
        visitorId: visitor.id,
        startedAt,
        endedAt: ts,
        durationMs: ts - startedAt,
        entryRoute,
        exitRoute: route,
        pageviews,
        clicks,
        errors,
        rageClicks: rage,
        deadClicks: dead,
        device,
        browser: pick(BROWSERS),
        os: pick(OSES),
        viewportW: vw,
        viewportH: vh,
        flags,
      });
    }

    for (const part of chunked(visitorRows, 100)) tx.insert(visitors).values(part).run();
    for (const part of chunked(sessionRows, 50)) tx.insert(sessions).values(part).run();
    for (const part of chunked(eventRows, 100)) tx.insert(events).values(part).run();

    return {
      projectId,
      publicKey,
      visitors: visitorRows.length,
      sessions: sessionRows.length,
      events: eventRows.length,
    };
  });
}
