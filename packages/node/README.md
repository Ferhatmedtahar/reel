# @app/node

Server SDK for Replay. Sends errors, request timings and logs from your backend. When a browser request carries a
`traceparent` header, the backend events join that visitor's session replay.

Zero dependencies. One ES module that runs on Node 18+, the Next.js edge runtime, AWS Lambda and Cloudflare Workers.

## Install

From a tarball (until you publish it to your own registry):

```bash
npm install ./app-node-0.1.0.tgz
```

Make the tarball with `pnpm --filter @app/node pack` in the Replay repo.

## Use

```ts
import { init, captureException, log, wrap } from '@app/node';

init({
  host: process.env.REPLAY_HOST!, // https://analytics.example.com
  secretKey: process.env.REPLAY_SECRET_KEY!, // sk_..., server only, never in browser code
  environment: 'production',
});

export const handler = wrap(async (req: Request) => {
  log('info', 'handling request');
  return new Response('ok');
});

try {
  await work();
} catch (err) {
  captureException(err);
}
```

`wrap` times the request, reports failures, and reads the browser's `traceparent` so the backend rows land in the
right session. The SDK never throws into your code: a failed send calls `onError` and is dropped.

On serverless, `await flush()` before the function returns so queued events are sent.

## Next.js (App Router, Next 15+)

```ts
// instrumentation.ts
import { register as registerApp, onRequestError } from '@app/node/next';

export function register() {
  registerApp({ host: process.env.REPLAY_HOST!, secretKey: process.env.REPLAY_SECRET_KEY! });
}
export { onRequestError };
```

## Options

| Option           | Default      | Meaning                                                        |
| ---------------- | ------------ | -------------------------------------------------------------- |
| `host`           | required     | Where Replay runs.                                             |
| `secretKey`      | required     | The project's `sk_` key.                                       |
| `environment`    | none         | `production`, `preview`, ...                                   |
| `release`        | none         | A git sha or version.                                          |
| `sampleRate`     | `1`          | Share of successful requests sent. Errors and logs always are. |
| `minLogLevel`    | `info`       | Lowest log level sent.                                         |
| `flushTimeoutMs` | `2000`       | How long a flush may wait.                                     |
| `enabled`        | `true`       | Turn off in tests.                                             |
| `fetch`          | global fetch | Custom fetch (tests, proxies).                                 |
| `onError`        | none         | Called when a send fails.                                      |

## Verify the package

`pnpm --filter @app/node pack:check` packs the tarball, installs it into an empty project outside the repo, and
checks that a log, an error and a traced request arrive at a local server.
