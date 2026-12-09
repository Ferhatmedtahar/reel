/// <reference types="vite-plus/client" />

// Values from apps/demo/.env.local. Only VITE_* names reach the browser; the secret key never does.
interface ImportMetaEnv {
  readonly VITE_REPLAY_KEY?: string;
  readonly VITE_REPLAY_HOST?: string;
  readonly VITE_REPLAY_RECORD?: string;
  readonly VITE_REPLAY_SAMPLE_RATE?: string;
  readonly VITE_REPLAY_CONSOLE?: string;
  readonly VITE_REPLAY_NETWORK?: string;
  readonly VITE_REPLAY_DEBUG?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
