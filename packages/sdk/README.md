# @app/web

Browser SDK for Replay: session replay, errors, web vitals and behavior analytics. The recorder (rrweb) is loaded
only when a session is recorded. What is recorded (console logs, canvas, masking, URLs, sampling, network
details) is set per project in the dashboard under **Recording**, so changing it needs no redeploy.

## Install

From a tarball (until you publish it to your own registry):

```bash
npm install ./app-web-0.1.0.tgz
```

Make the tarball with `pnpm --filter @app/web pack` in the Replay repo.

## Next.js (no `index.html` to edit)

```bash
# .env.local  (set where you build the site; Next reads NEXT_PUBLIC_ variables at build time)
NEXT_PUBLIC_REPLAY_KEY=pk_...
NEXT_PUBLIC_REPLAY_HOST=https://analytics.example.com
```

```tsx
// app/layout.tsx
import { Replay } from '@app/web/next';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html>
      <body>
        <Replay />
        {children}
      </body>
    </html>
  );
}
```

Or, on Next 15.3+, with no component at all:

```ts
// instrumentation-client.ts
import '@app/web/auto';
```

Optional: `NEXT_PUBLIC_REPLAY_SAMPLE=0.25` records a quarter of sessions.

## Vite, React, any bundler

```ts
import { init } from '@app/web';

init({ key: import.meta.env.VITE_REPLAY_KEY, host: import.meta.env.VITE_REPLAY_HOST });
```

## Script tag

```html
<script src="https://analytics.example.com/sdk.js" data-key="pk_..." defer></script>
```

## Use

```ts
import { track, identify, captureException } from '@app/web';

track('checkout_started', { items: 3 }); // never pass personal data
identify('user-42');
```

The key (`pk_...`) is public and safe in client code. Never use the secret key (`sk_...`) in a browser.
