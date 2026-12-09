import type { InitOptions } from '@app/web';

export interface DemoConfig {
  key: string;
  host: string;
}

export type ConfigSource = 'env' | 'setup';

const STORAGE = 'demo.config';
const DEFAULT_HOST = 'http://localhost:3000';
const CONSOLE_LEVELS = ['error', 'warn', 'info', 'log', 'debug'] as const;
type ConsoleLevel = (typeof CONSOLE_LEVELS)[number];

/**
 * Where to send data. `apps/demo/.env.local` wins (VITE_REPLAY_KEY, VITE_REPLAY_HOST). Without it, open the
 * demo once as `/?key=pk_...&host=http://localhost:3000` or use the Setup page; the values are remembered.
 */
export function loadConfig(): { config: DemoConfig; source: ConfigSource } | null {
  const envKey = import.meta.env.VITE_REPLAY_KEY?.trim();
  if (envKey) {
    return {
      config: { key: envKey, host: import.meta.env.VITE_REPLAY_HOST?.trim() || DEFAULT_HOST },
      source: 'env',
    };
  }
  const params = new URLSearchParams(location.search);
  const key = params.get('key');
  if (key) {
    const config = { key, host: params.get('host') ?? DEFAULT_HOST };
    saveConfig(config);
    history.replaceState(null, '', location.pathname);
    return { config, source: 'setup' };
  }
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE) ?? 'null') as DemoConfig | null;
    return stored ? { config: stored, source: 'setup' } : null;
  } catch {
    return null;
  }
}

export function saveConfig(config: DemoConfig): void {
  localStorage.setItem(STORAGE, JSON.stringify(config));
}

function flag(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  return !['false', '0', 'off', 'no'].includes(value.trim().toLowerCase());
}

/** SDK switches from .env.local, so each one can be tried without touching code. */
export function sdkOptions(): Omit<InitOptions, 'key' | 'host'> {
  const env = import.meta.env;
  const sample = env.VITE_REPLAY_SAMPLE_RATE?.trim() ? Number(env.VITE_REPLAY_SAMPLE_RATE) : 1;
  const consoleLevels = (env.VITE_REPLAY_CONSOLE ?? 'error,warn,info,log')
    .split(',')
    .map((l) => l.trim())
    .filter((l): l is ConsoleLevel => (CONSOLE_LEVELS as readonly string[]).includes(l));
  return {
    debug: flag(env.VITE_REPLAY_DEBUG, true),
    network: flag(env.VITE_REPLAY_NETWORK, true),
    console: env.VITE_REPLAY_CONSOLE === 'false' ? false : consoleLevels,
    replay: flag(env.VITE_REPLAY_RECORD, true)
      ? { sampleRate: Number.isFinite(sample) && sample >= 0 && sample <= 1 ? sample : 1 }
      : false,
  };
}
