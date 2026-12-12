import { initFromEnv } from './env.ts';

// `import '@app/web/auto'` in Next's `instrumentation-client.ts` (or any client entry) starts tracking from
// the NEXT_PUBLIC_REPLAY_* variables. Nothing else is needed.
export * from './index.ts';
initFromEnv();
