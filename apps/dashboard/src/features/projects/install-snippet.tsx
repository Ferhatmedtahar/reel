import { useState } from 'react';
import { Button } from '../../shared/ui/button.tsx';

type Way = 'script' | 'next' | 'vite';

const WAYS: { id: Way; label: string }[] = [
  { id: 'script', label: 'Script tag' },
  { id: 'next', label: 'Next.js' },
  { id: 'vite', label: 'Vite / React' },
];

/** What to paste for each way of installing. The key goes in an environment variable where there is one. */
export function snippetFor(
  way: Way,
  publicKey: string,
  host: string,
): { code: string; note: string } {
  if (way === 'next') {
    return {
      code: `# .env.local
NEXT_PUBLIC_REPLAY_KEY=${publicKey}
NEXT_PUBLIC_REPLAY_HOST=${host}

// app/layout.tsx
import { Replay } from '@app/web/next';
// ...inside <body>:
<Replay />`,
      note: 'Install the package first (npm install @app/web). Set the two variables where you build the site, then restart the build: Next reads them at build time.',
    };
  }
  if (way === 'vite') {
    return {
      code: `# .env
VITE_REPLAY_KEY=${publicKey}
VITE_REPLAY_HOST=${host}

// src/main.tsx
import { init } from '@app/web';
init({
  key: import.meta.env.VITE_REPLAY_KEY,
  host: import.meta.env.VITE_REPLAY_HOST,
});`,
      note: 'Install the package first (npm install @app/web). The key is public, so it is safe in client code.',
    };
  }
  return {
    code: `<script src="${host}/sdk.js" data-key="${publicKey}" defer></script>`,
    note: 'Paste it before the closing head tag of your site.',
  };
}

/** The install code for a project. The key is public; recording settings are read from the server. */
export function InstallSnippet({ publicKey }: { publicKey: string }) {
  const [copied, setCopied] = useState(false);
  const [way, setWay] = useState<Way>('script');
  const { code, note } = snippetFor(way, publicKey, window.location.origin);
  return (
    <div className="flex flex-col gap-2 text-left">
      <div role="radiogroup" aria-label="How to install" className="flex flex-wrap gap-1.5">
        {WAYS.map((w) => (
          <button
            key={w.id}
            type="button"
            role="radio"
            aria-checked={way === w.id}
            onClick={() => setWay(w.id)}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium ${way === w.id ? 'bg-accent-soft text-accent-ink' : 'text-muted hover:text-ink'}`}
          >
            {w.label}
          </button>
        ))}
      </div>
      <code className="block overflow-x-auto whitespace-pre rounded-lg border border-line bg-sunken px-3 py-2.5 font-mono text-xs">
        {code}
      </code>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted">{note}</p>
        <Button
          className="h-8 shrink-0 text-xs"
          onClick={() => {
            void navigator.clipboard.writeText(code).then(() => setCopied(true));
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  );
}
