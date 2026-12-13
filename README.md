<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
  <img src=".github/assets/logo-light.svg" alt="Reel" width="320">
</picture>

<br>

**Self-hosted session replay, error tracking and behavior analytics.**
<br>
One container. One volume. Your data stays on your server.

[![CI](https://github.com/Ferhatmedtahar/session-replay/actions/workflows/ci.yml/badge.svg)](https://github.com/Ferhatmedtahar/session-replay/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-F2641A.svg)](LICENSE)
![Status: early](https://img.shields.io/badge/status-early-F2641A.svg)

</div>

> [!NOTE]
> Reel is in an early stage. It works and it is tested, but the API, the database schema and the SDK can still
> change, and a few parts have not been tried in production yet (see [Status](#status)). Please try it, break it,
> and open an issue.

## What it does

Reel watches what visitors do on your site, so you can see what went wrong and why.

- **Session replay.** Watch a visit as it happened, with a timeline of page views, errors, console output and
  network requests. Jump to any moment from the timeline.
- **Error tracking.** Errors are grouped into issues, with the session that hit them one click away.
- **Behavior analytics.** Clicks, rage clicks and dead clicks, scroll depth, web vitals, routes and heatmaps.
- **Per-project recording settings.** Choose what is recorded (console levels, network headers and bodies, masking,
  URL rules, sampling) in the dashboard. No redeploy needed.
- **Privacy built in.** Password fields are always masked and card fields are always blocked. Page code can only
  make the rules stricter, never looser. Network bodies are cleaned on the server before they are stored.
- **Retention you control.** Set how long events and replays are kept, per project.
- **Alerts.** Webhook and Telegram.
- **Backend SDK.** Send errors, requests and logs from Node, edge, Lambda and Workers, and see them next to the
  browser session that caused them.
- **MCP endpoint.** Let an AI assistant read your sessions, issues and heatmaps (read-only, scoped by token).
- **Observability.** Prometheus `/metrics` and OpenTelemetry (OTLP) push for logs and metrics.

## Quick start

You need Docker. Reel runs as a single container with one SQLite database on one volume.

```bash
git clone https://github.com/Ferhatmedtahar/session-replay.git
cd session-replay
docker compose -f docker/compose.yml up -d --build
```

Open <http://localhost:3000> and sign in with `ADMIN_PASSWORD`.

> [!WARNING]
> The values in `docker/compose.yml` are placeholders. Before you use Reel for anything real, change
> `ADMIN_PASSWORD` and `SESSION_SECRET` (16 characters or more), and set `PUBLIC_URL` to the address people will
> reach it at.

Useful commands:

```bash
docker compose -f docker/compose.yml logs -f      # follow the logs
docker compose -f docker/compose.yml down         # stop, keep your data
docker compose -f docker/compose.yml down -v      # stop and delete all data
```

For HTTPS on a server with a domain, see `docker/compose.caddy.yml` (Caddy). For AWS, see
[`examples/aws`](examples/aws).

## Add it to your site

1. In the dashboard, create a project and copy its public key (`pk_...`).
2. In your site's folder, run the setup command shown in the dashboard. It detects your framework, adds the script
   and the settings, and lists every change it makes:

   ```bash
   curl -fsSL http://localhost:3000/setup.js | node - --key pk_... --host http://localhost:3000 --yes
   ```

   It supports Next.js (App Router), React and Vue (Vite), SvelteKit, Nuxt, Angular and plain HTML. Run it twice and
   nothing changes the second time. It refuses a secret key (`sk_...`).

3. Open your site. The dashboard shows **Receiving events** when the first visit arrives.

Prefer to do it by hand? Add one tag:

```html
<script src="http://localhost:3000/sdk.js" data-key="pk_..." defer></script>
```

Use the **public** key (`pk_...`) in the browser. The secret key (`sk_...`) is for your backend only and must never
be shipped to a page. The browser SDK has its own [README](packages/sdk/README.md) with Next.js and Vite examples.

## Configuration

Everything is set with environment variables. These are the ones you will most likely touch.

| Variable                                 | Default           | What it does                                                         |
| ---------------------------------------- | ----------------- | -------------------------------------------------------------------- |
| `PUBLIC_URL`                             | required          | The full address of your Reel, e.g. `https://analytics.example.com`. |
| `ADMIN_PASSWORD`                         | required          | Password for the dashboard (8 characters or more).                   |
| `SESSION_SECRET`                         | required          | Signs login sessions (16 characters or more). Keep it secret.        |
| `ADMIN_EMAIL`                            | `admin@localhost` | The admin login email.                                               |
| `PORT`                                   | `3000`            | Port the server listens on.                                          |
| `DATA_DIR`                               | `/data`           | Where the database and replays live. Mount a volume here.            |
| `RETENTION_DAYS_EVENTS`                  | `90`              | Days to keep events. Projects can override it.                       |
| `RETENTION_DAYS_REPLAY`                  | `30`              | Days to keep replays. Projects can override it.                      |
| `REPLAY_MAX_BYTES_PER_SESSION`           | `10485760`        | Size cap for one session's replay (10 MB).                           |
| `TRUST_PROXY`                            | `false`           | Set to `true` only behind your own reverse proxy.                    |
| `ALERT_WEBHOOK_URL`                      | unset             | Send alerts to a webhook.                                            |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | unset             | Send alerts to Telegram.                                             |
| `METRICS_TOKEN`                          | unset             | Bearer token for Prometheus. Unset means `/metrics` answers 404.     |
| `OTEL_EXPORTER_OTLP_ENDPOINT`            | unset             | Push logs and metrics to an OpenTelemetry collector.                 |
| `MCP_ENABLED`                            | `true`            | Turn the MCP endpoint off with `false`.                              |

The full list, with validation rules, is in [`apps/server/src/config/config.ts`](apps/server/src/config/config.ts).

## How it is built

```
apps/
  server/       Hono API and ingest, SQLite (Drizzle), serves the dashboard and the SDK
  dashboard/    React, Vite, Tailwind, TanStack Query
packages/
  sdk/          Browser SDK (replay with rrweb, errors, web vitals, behavior) and the setup command
  node/         Server SDK for Node, edge, Lambda and Workers
  shared/       Types and rules shared by all of the above
  integration/  End-to-end tests: SDK to server
docker/         Dockerfile, compose files, Caddy, stress-test kit
examples/       AWS and observability (Prometheus, Grafana, Alloy) examples
```

A replay is stored as rrweb JSON events, not as a video, so it stays small and the text in it can be masked. The
browser SDK core is kept under 10 KB gzipped, and the recorder loads only when a session is recorded.

## Development

You need Node 22 and pnpm 10.

```bash
pnpm install
pnpm check         # lint and format
pnpm typecheck
pnpm test
pnpm -r build
```

Never commit `.env` files or keys. Put variable names, without values, in `.env.example`.

## Status

What is solid: the ingest, replay, errors, analytics, privacy rules and settings are covered by tests, and the
size budgets of the SDK are enforced in CI.

What is not done or not yet tried:

- The Caddy compose file and the EC2 boot script (`docker/ec2-user-data.sh`) have not been run end to end.
- The AWS examples have not been run against a real AWS account.
- The setup command is tested on Next.js. The other frameworks are covered by unit tests only.
- A ready-made Docker image is not published yet. Build it from source as shown above.
- Canvas is recorded but shown blank in the player, because showing it safely needs a separate player origin.
- The npm packages use the placeholder scope `@app` and are not published yet.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first: it covers the setup, the
checks (`pnpm check`, `pnpm typecheck`, `pnpm test`, `pnpm -r build`), the commit format (`pnpm commit` guides you)
and the rules for pull requests. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

Found a security problem? Please do not open a public issue. Follow [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). You can use, change and self-host Reel for free, for any purpose.
