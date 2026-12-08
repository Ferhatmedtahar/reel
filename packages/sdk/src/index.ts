import { setReplayLoader } from './core.ts';

export * from './core.ts';

// Bundlers split this into its own chunk, so apps that never record pay nothing for rrweb.
setReplayLoader(() => import('./replay.ts'));
