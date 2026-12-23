<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
  <img src=".github/assets/logo-light.svg" alt="Reel" width="320">
</picture>

<br>

**Self-hosted session replay, error tracking and behavior analytics.**
<br>
One container. One volume. Your data stays on your server.

[![CI](https://github.com/Ferhatmedtahar/reel/actions/workflows/ci.yml/badge.svg)](https://github.com/Ferhatmedtahar/reel/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-F2641A.svg)](LICENSE)
![Status: early](https://img.shields.io/badge/status-early-F2641A.svg)

**[Try the live demo →](https://reel-docs.vercel.app/demo/overview/)** · [Docs](https://reel-docs.vercel.app/) ·
[Quickstart](https://reel-docs.vercel.app/quickstart/)

<a href="https://reel-docs.vercel.app/demo/overview/">
  <img src=".github/assets/demo.gif" alt="Reel dashboard: from the overview to a session replay with its timeline" width="800">
</a>

<sub>The demo runs in your browser with made-up data. No sign-up, nothing to install.</sub>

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
- **Retention you control.** Replays are kept 30 days and events 90 days by default. Change both globally or per
  project, and old data is deleted automatically (see [Retention and disk usage](#retention-and-disk-usage)).
- **Alerts.** Webhook and Telegram.
- **Backend SDK.** Send errors, requests and logs from Node, edge, Lambda and Workers, and see them next to the
  browser session that caused them.
- **MCP endpoint.** Let an AI assistant read your sessions, issues and heatmaps, and what a user saw in a
  recording, as text (read-only, scoped by token).
- **Observability.** Prometheus `/metrics` and OpenTelemetry (OTLP) push for logs and metrics.

## Quick start

You need Docker. Reel runs as a single container with one SQLite database on one volume.

```bash
git clone https://github.com/Ferhatmedtahar/reel.git
cd reel
docker compose -f docker/compose.yml up -d
```

This pulls the published image, `ghcr.io/ferhatmedtahar/reel:latest` (amd64 and arm64). To build from source instead,
add `--build`.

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

| Variable                                 | Default                                                                          | What it does                                                                                                                                          |
| ---------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PUBLIC_URL`                             | required                                                                         | The full address of your Reel, e.g. `https://analytics.example.com`.                                                                                  |
| `ADMIN_PASSWORD`                         | required                                                                         | Password for the dashboard (8 characters or more).                                                                                                    |
| `SESSION_SECRET`                         | required                                                                         | Signs login sessions (16 characters or more). Keep it secret.                                                                                         |
| `ADMIN_EMAIL`                            | `admin@localhost`                                                                | The admin login email.                                                                                                                                |
| `PORT`                                   | `3000`                                                                           | Port the server listens on.                                                                                                                           |
| `DATA_DIR`                               | `/data`                                                                          | Where the database and replays live. Mount a volume here.                                                                                             |
| `RETENTION_DAYS_EVENTS`                  | `90`                                                                             | Days to keep events. Projects can override it, and it can also be changed in dashboard settings.                                                      |
| `RETENTION_DAYS_REPLAY`                  | `30`                                                                             | Days to keep replays. Projects can override it, and it can also be changed in dashboard settings.                                                     |
| `REPLAY_MAX_BYTES_PER_SESSION`           | `10485760`                                                                       | Size cap for one session's replay (10 MB).                                                                                                            |
| `TRUST_PROXY`                            | `false`                                                                          | Set to `true` only behind your own reverse proxy.                                                                                                     |
| `ALERT_WEBHOOK_URL`                      | unset                                                                            | Send alerts to a webhook.                                                                                                                             |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | unset                                                                            | Send alerts to Telegram.                                                                                                                              |
| `METRICS_TOKEN`                          | unset                                                                            | Bearer token for Prometheus. Unset means `/metrics` answers 404.                                                                                      |
| `OTEL_EXPORTER_OTLP_ENDPOINT`            | unset                                                                            | Push logs and metrics to an OpenTelemetry collector.                                                                                                  |
| `MCP_ENABLED`                            | `true`                                                                           | Turn the MCP endpoint off with `false`.                                                                                                               |
| `ASSISTANT_ENABLED`                      | `false`                                                                          | Turn on the dashboard assistant. It sends project data to Google Gemini or Anthropic Claude (see `docs/privacy.md`).                                  |
| `GEMINI_API_KEY`                         | unset                                                                            | Gemini API key for the assistant. Can also be set, encrypted, in Settings.                                                                            |
| `ASSISTANT_MODELS`                       | `gemini-3.1-flash-lite,gemini-3-flash-preview,claude-sonnet-5-5,claude-opus-5-5` | Models the admin may pick. `claude-*` ids use the Claude key, the rest Gemini. Only models with a key are offered.                                    |
| `ASSISTANT_ANTHROPIC_API_KEY`            | unset                                                                            | Anthropic API key for the Claude models. Its own name, so a key exported for other tools is never picked up. Can also be set, encrypted, in Settings. |

The full list, with validation rules, is in [`apps/server/src/config/config.ts`](apps/server/src/config/config.ts).

## Retention and disk usage

Reel deletes old data for you, so the volume does not grow forever.

### How retention works

- **Defaults.** Replays are kept for 30 days and events for 90 days.
- **Global setting.** Change `RETENTION_DAYS_REPLAY` and `RETENTION_DAYS_EVENTS`, or edit the same values in the
  dashboard settings.
- **Per project.** Each project can override both values (`retentionDaysReplay`, `retentionDaysEvents`, or
  `retention.replayDays` and `retention.eventsDays` in its recording config). A project with no override uses the
  global value.
- **When it runs.** A retention job starts one minute after the server boots and then runs once a day.
- **What it deletes, in order.** Old replay chunks and their files, then old events, requests, logs and error
  occurrences, then whole old sessions, then visitors and issues that no longer have any data. It works in small
  slices so it does not lock the database for long.
- **What you see.** When a replay has been deleted, the dashboard shows "This recording has expired".

### Where the space goes

| What                                     | Where it is stored                                                               |
| ---------------------------------------- | -------------------------------------------------------------------------------- |
| Replay data (the rrweb events)           | Gzip files: `DATA_DIR/replay/<project>/<yyyy-mm-dd>/<sessionHash>/<seq>.json.gz` |
| Replay chunk metadata                    | SQLite                                                                           |
| Events, requests, logs, errors, sessions | SQLite                                                                           |

In the stress test below, almost all of the disk was the SQLite database, not the replay files. So on a small disk,
the setting that matters most is usually `RETENTION_DAYS_EVENTS`, not the replay retention.

### What we measured

The numbers below come from the bundled stress kit, report
[`docker/stress/reports/2026-12-10-broadband.md`](docker/stress/reports/2026-12-10-broadband.md). The workload is
synthetic: 5 projects, 20% of sessions recorded, 5 to 25 events every 5 seconds, and each replay starts with a full
snapshot of about 150 KB of JSON (before gzip) followed by small chunks.

| Step                            | `/data` total  | SQLite database         | Replay files  | Replay chunks accepted  |
| ------------------------------- | -------------- | ----------------------- | ------------- | ----------------------- |
| 100 visitors, 90 s              | about 25.4 MiB | about 26.3 MB           | about 0.46 MB | 332                     |
| 250 visitors, 90 s (cumulative) | about 74.3 MiB | not recorded separately | about 1.5 MB  | not recorded separately |

That is roughly 1.3 to 1.4 KB per stored replay chunk on disk in this workload.

> [!IMPORTANT]
> These are not a promise for your site. Real usage depends on session length, how big your pages are (DOM size),
> how many sessions you record, and how many events your pages produce. A real page will usually give larger
> replays than this synthetic test, so treat the replay numbers as a lower bound. A documented size per 1,000
> recorded sessions is not measured yet (see [Status](#status)).

### Keeping a small VPS small

- Lower `RETENTION_DAYS_EVENTS` first. Events and the SQLite database are where most of the space goes.
- Lower the sampling rate for a project if you do not need every session recorded.
- Lower `RETENTION_DAYS_REPLAY` if replays are filling the disk on your pages.
- Lower `REPLAY_MAX_BYTES_PER_SESSION` to cap a single long or heavy session (10 MB by default, so 1,000
  sessions can never exceed 10 GB of replay files, even in the worst case).
- Watch the size of the volume mounted at `DATA_DIR` (`du -sh`), and split the database file from the `replay/`
  folder to see which one is growing.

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
replay bytes are written as gzip files on disk and the database keeps only their metadata. The browser SDK core is
kept under 10 KB gzipped, and the recorder loads only when a session is recorded.

## Architecture

Reel is one process and one database file. A browser SDK sends batches to the server. The server stores them and the
dashboard, served by the same process, reads them back.

```mermaid
flowchart LR
  subgraph Site["Your site (visitor's browser)"]
    SDK["Browser SDK<br/>events, errors, console,<br/>clicks, web vitals"]
    REC["Recorder (rrweb)<br/>loaded only when sampled"]
  end
  BE["Your backend<br/>@app/node"]

  subgraph Reel["Reel container (one Node process)"]
    GUARD["Ingest guards<br/>overload, rate limit,<br/>key, origin"]
    ING["Ingest<br/>parse, scrub, dedupe"]
    JOBS["Background work<br/>alerts every 30 s,<br/>retention daily"]
    API["Dashboard API<br/>and MCP"]
    DASH["Dashboard (React)"]
  end

  DB[("SQLite<br/>events, sessions,<br/>issues, heatmap cells")]
  FS[("Disk<br/>gzipped replay chunks<br/>one folder per day")]
  OUT["Webhook, Telegram,<br/>Prometheus, OTLP"]
  AI["AI assistant<br/>(MCP, OAuth, read-only)"]

  SDK -- "POST /v1/e" --> GUARD
  REC -- "POST /v1/r" --> GUARD
  BE -- "POST /v1/server<br/>secret key" --> GUARD
  GUARD --> ING
  ING --> DB
  ING --> FS
  JOBS --> DB
  JOBS --> OUT
  DASH --> API --> DB
  API --> FS
  AI --> API
```

**Write path (ingest).** The SDK batches events and posts them. The server checks the project key, the origin and
the rate limits, removes personal data, and writes the batch in one short database transaction. Every event has an
id, so a retried batch changes nothing. Replay chunks go to disk as gzip files, and the database keeps only their
metadata.

**Read path (dashboard).** Overview, Routes, Users, Heatmaps and Issues are computed from the stored rows when you
open the page. There are no pre-computed rollup tables.

**Replay.** The recorder saves the page once as a JSON snapshot, then every change as a small event. The player
rebuilds the page from those events inside a sandboxed iframe. Heatmaps are drawn on top of one such rebuilt page.

## Why it is built this way

Reel is a self-hosted tool for small teams. Almost every choice below follows from three goals: **be easy to run**
(one container, nothing else to operate), **keep visitors' data safe by default**, and **never slow down the site
that has the SDK**. Each row says what was chosen, why, and what it costs. Knowing the cost is the point.

| Decision                                                                                           | Why                                                                                                                                                                                                          | What it costs                                                                                              |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| **One container, one SQLite file** (WAL mode) instead of Postgres plus a queue plus object storage | A person can start it with one `docker compose up`. SQLite writes are fast, and a single file is easy to back up.                                                                                            | One writer, so ingest has a ceiling (about 250 simultaneous visitors measured on a shared SSD).            |
| **Replay stored as rrweb JSON events, not video**                                                  | Small, searchable, and text can be masked before it leaves the browser. Seeking is instant.                                                                                                                  | The player must rebuild the page, so canvas, cross-origin iframes and some fonts do not replay.            |
| **Replay bytes in gzip files on disk, metadata in the database**                                   | Keeps the database small and fast. One folder per day makes retention a cheap folder delete.                                                                                                                 | Backups must include the data folder, not only the `.db` file.                                             |
| **Hono with Nest-style modules, without decorators**                                               | Hono is small and fast and runs on plain Node. Modules (controller, service, repo) give the structure of Nest with no framework or build magic.                                                              | The team must keep the boundaries by convention: modules talk to each other only through services.         |
| **Core SDK under 10 KB gzipped, recorder loaded on demand**                                        | The SDK runs on someone else's site, so it must be light. The 24 KB recorder is fetched only for sampled sessions. The size budget is checked in CI.                                                         | Two bundles to ship and a small delay before recording starts.                                             |
| **Ids in `localStorage`, no cookies**                                                              | No cookie banner for the SDK's own ids, no third-party cookie rules, no cookie sent with every request.                                                                                                      | Ids are per browser and per origin. Cross-device identity needs `identify()`.                              |
| **Idempotent ingest** (event id plus `ON CONFLICT DO NOTHING`)                                     | Networks fail and browsers retry. At-least-once delivery plus unique ids gives exactly-once storage with no coordination.                                                                                    | Every event needs a stable id, and counters may only add rows that were really new.                        |
| **Shed load with `429 Retry-After`, no in-memory queue**                                           | A queue only moves the cost, and a crash loses batches that were already acknowledged. The SDK already backs off on 429.                                                                                     | Under heavy load, events arrive later, and the SDK drops the oldest events if its own queue (1,000) fills. |
| **Analytics computed at read time, no rollups**                                                    | Less code, no stale numbers, and a covering index keeps routes at about 12 ms with 100k events.                                                                                                              | It will slow down with very large data. Rollups are the planned next step.                                 |
| **Privacy enforced in two places**                                                                 | The browser masks inputs and blocks card fields. The server scrubs again (emails, long numbers, keys, tokens), because a client can be old or hostile.                                                       | Slightly more server work, and masked text cannot be recovered.                                            |
| **The server decides what is recorded** (`GET /v1/config`, per project)                            | Change masking, sampling or network capture in the dashboard with no redeploy. A privacy floor stays fixed: passwords are always masked and card fields always blocked. Page code can only narrow the rules. | One extra small request, cached for 60 seconds.                                                            |
| **Public key in the page, secret key for the backend**                                             | The public key is visible to everyone, so it can only write events. Backend events need the secret key and are refused if they carry an `Origin`.                                                            | Two keys to explain and rotate.                                                                            |
| **Heatmaps stored as grid cells** (50 columns by 50 px rows, per UTC day)                          | The browser sends counts, not every click, so the data is tiny and cannot reveal what a person typed.                                                                                                        | Cells are coarse, and a range is widened to whole UTC days.                                                |
| **Settings: environment variable, then dashboard, then default**                                   | Operators who deploy with env keep control, and everyone else gets a UI. Secret values are stored encrypted.                                                                                                 | Some settings (OTLP, MCP switch) stay env-only because they apply only at boot.                            |
| **MCP with its own OAuth 2.1 server**                                                              | AI clients can connect without a separate identity provider. All tools are read-only, scoped to the token's projects, and logged.                                                                            | It is security-sensitive code that Reel now owns and must keep correct.                                    |
| **Hand-written metrics, SVG charts, small dependency list**                                        | Smaller image, smaller dashboard bundle (about 132 KB gzipped), less to update.                                                                                                                              | More code of our own to test.                                                                              |

### Rules that shaped the design

1. **Never trust the browser.** Every limit, scrub and permission is checked again on the server.
2. **Never block the page.** The SDK catches its own errors, caps its own output (20 errors a minute, 200 clicks per
   page) and gives up quietly.
3. **Retries must be safe.** Anything the SDK can send twice must be harmless the second time.
4. **Every pile of data has a limit and an expiry.** Per-session replay size, event sizes, queue sizes, metric
   series, and retention windows all have a number.
5. **The smallest thing that works, with the cost written down.** Every choice that was not obvious is recorded with
   its reason, and the table above is the short version of that record.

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

What is solid: the ingest, replay, errors, analytics, privacy rules, retention and settings are covered by tests,
and the size budgets of the SDK are enforced in CI.

What is not done or not yet tried:

- Disk usage per 1,000 recorded sessions is not measured yet. The only numbers are from the synthetic stress
  test in [Retention and disk usage](#retention-and-disk-usage).
- The Caddy compose file and the EC2 boot script (`docker/ec2-user-data.sh`) have not been run end to end.
- The AWS examples have not been run against a real AWS account.
- The setup command is tested on Next.js. The other frameworks are covered by unit tests only.
- Reel is tested with Docker on Linux. It has not been tried on ARM boards such as a Raspberry Pi.
- Canvas is recorded but shown blank in the player, because showing it safely needs a separate player origin.
- The npm packages use the placeholder scope `@app` and are not published yet.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first: it covers the setup, the
checks (`pnpm check`, `pnpm typecheck`, `pnpm test`, `pnpm -r build`), the commit format (`pnpm commit` guides you)
and the rules for pull requests. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

Found a security problem? Please do not open a public issue. Follow [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). You can use, change and self-host Reel for free, for any purpose.
