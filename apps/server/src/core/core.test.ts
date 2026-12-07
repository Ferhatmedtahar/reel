import { pino } from 'pino';
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { createExceptionFilter } from '../common/exception-filter.ts';
import {
  createApplication,
  defineController,
  defineModule,
  defineProvider,
  ForbiddenException,
  type Guard,
  type Interceptor,
  type Provider,
} from './index.ts';

const log: string[] = [];
beforeEach(() => {
  log.length = 0;
});

const DenyGuard: Guard = defineProvider('DenyGuard', () => () => {
  log.push('guard');
  throw new ForbiddenException();
});
const AllowGuard: Guard = defineProvider('AllowGuard', () => () => {
  log.push('guard');
});
const Tracer: Interceptor = defineProvider('Tracer', () => async (_ctx, next) => {
  log.push('interceptor:before');
  const out = await next();
  log.push('interceptor:after');
  return out;
});
const Greeter = defineProvider('Greeter', () => ({ greet: (n: string) => `hi ${n}` }));

function build(guard: Guard) {
  const controller = defineController(
    '/g',
    { guards: [guard], interceptors: [Tracer] },
    ({ inject, route }) => {
      const greeter = inject(Greeter);
      return [
        route.post(
          '/',
          ({ body }) => {
            log.push('handler');
            return { msg: greeter.greet(body.name) };
          },
          { schemas: { body: z.object({ name: z.string() }) } },
        ),
      ];
    },
  );
  const mod = defineModule({
    name: 'M',
    providers: [Greeter, Tracer, DenyGuard, AllowGuard],
    controllers: [controller],
  });
  const { app } = createApplication(mod);
  app.onError(createExceptionFilter(pino({ level: 'silent' })));
  return app;
}

const post = (app: ReturnType<typeof build>, body: unknown) =>
  app.request('/g', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });

describe('request pipeline', () => {
  it('runs guard, interceptor, pipe, handler, in that order', async () => {
    const res = await post(build(AllowGuard), { name: 'a' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ msg: 'hi a' });
    expect(log).toEqual(['guard', 'interceptor:before', 'handler', 'interceptor:after']);
  });

  it('a denying guard answers 403 and nothing else runs', async () => {
    const res = await post(build(DenyGuard), { name: 'a' });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: { code: 'forbidden', message: 'Forbidden' } });
    expect(log).toEqual(['guard']);
  });

  it('invalid body answers 400 validation_failed and the handler never runs', async () => {
    const res = await post(build(AllowGuard), { name: 1 });
    expect(res.status).toBe(400);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('validation_failed');
    expect(log).not.toContain('handler');
  });

  it('non-JSON body answers 400 bad_request', async () => {
    const app = build(AllowGuard);
    const res = await app.request('/g', { method: 'POST', body: '{nope' });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('bad_request');
  });
});

describe('module boundaries', () => {
  it('refuses to inject a provider that is not exported', () => {
    const Secret = defineProvider('Secret', () => 1);
    const A = defineModule({ name: 'A', providers: [Secret], exports: [] });
    const Spy = defineProvider('Spy', (inject) => inject(Secret));
    const B = defineModule({ name: 'B', imports: [A], providers: [Spy] });
    expect(() => createApplication(B).container.inject(Spy)).toThrow(/cannot inject "Secret"/);
  });

  it('allows injecting what an imported module exports', () => {
    const Pub = defineProvider('Pub', () => 42);
    const A = defineModule({ name: 'A', providers: [Pub], exports: [Pub] });
    const User = defineProvider('User', (inject) => inject(Pub) + 1);
    const B = defineModule({ name: 'B', imports: [A], providers: [User] });
    expect(createApplication(B).container.inject(User)).toBe(43);
  });

  it('rejects exporting something the module does not provide', () => {
    const P = defineProvider('P', () => 1);
    expect(() => defineModule({ name: 'X', exports: [P] })).toThrow(/does not provide/);
  });

  it('detects circular dependencies', () => {
    const a: Provider<number> = defineProvider('a', (i) => i(b));
    const b: Provider<number> = defineProvider('b', (i) => i(a));
    const M = defineModule({ name: 'M', providers: [a, b] });
    expect(() => createApplication(M).container.inject(a)).toThrow(/Circular/);
  });
});
