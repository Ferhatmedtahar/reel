'use client';
import { initFromEnv } from './env.ts';

// Importing this module in a client component starts tracking. A second import is ignored by `init`.
initFromEnv();

/**
 * Put `<Replay />` once in the root layout. It renders nothing; it only starts tracking from the
 * NEXT_PUBLIC_REPLAY_KEY and NEXT_PUBLIC_REPLAY_HOST variables.
 */
export function Replay(): null {
  return null;
}
