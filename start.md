# How to start

Two parts: the Reel container (this repo) and the docs/landing site (`reel-docs`, a separate repo).

## 1. Reel (container + compose)

Run from the repo root, `session-replay/`.

### Quick start (local, http://localhost:3000)

```bash
docker compose -f docker/compose.yml up -d --build
```

- Builds the image from `docker/Dockerfile`, starts one container `app`, data in the named volume `data`.
- Dashboard: http://localhost:3000. Sign in with `ADMIN_PASSWORD`.
- The defaults in `docker/compose.yml` are placeholders. Change `ADMIN_PASSWORD` and `SESSION_SECRET`
  (16+ characters) before using it for anything real.

Useful commands:

```bash
docker compose -f docker/compose.yml logs -f     # logs
docker compose -f docker/compose.yml restart     # restart
docker compose -f docker/compose.yml down        # stop, keeps data
docker compose -f docker/compose.yml down -v     # stop AND delete all data
```

### Plain `docker run` (no compose)

```bash
docker build -f docker/Dockerfile -t replay:local .
docker run -d --name replay -p 3000:3000 -v replay-data:/data \
  -e PUBLIC_URL=http://localhost:3000 \
  -e ADMIN_PASSWORD='change-me-please' \
  -e SESSION_SECRET='change-me-too-please-0123456789' \
  replay:local
```

### Production with HTTPS (Caddy, a server with a domain)

1. Point the domain's DNS A/AAAA record at the server.
2. Create the secrets file:

   ```bash
   cd docker
   printf 'ADMIN_PASSWORD=%s\nSESSION_SECRET=%s\nMETRICS_TOKEN=%s\n' "$(openssl rand -base64 18)" \
     "$(openssl rand -hex 32)" "$(openssl rand -hex 24)" > reel.conf && chmod 600 reel.conf
   ```

3. Start:

   ```bash
   REEL_DOMAIN=analytics.example.com docker compose -f compose.caddy.yml --env-file reel.conf up -d --build
   ```

Not tested end to end yet (see "Untested" below). `reel.conf` is gitignored. Never commit it.

### Add the SDK to a site

1. In the dashboard open Projects, create a project, copy its public key (`pk_...`).
2. Put this on the site you want to record:

   ```html
   <script src="http://localhost:3000/sdk.js" data-key="pk_..." defer></script>
   ```

### Checks (before you commit)

```bash
pnpm install
vp run check       # lint + format
pnpm -r typecheck
vp test run
```

## 2. Docs / landing site (`reel-docs`)

Separate repo: `/home/ferhat/Desktop/projects/recent_projects/reel-docs`. Astro + Starlight.

```bash
cd ../reel-docs
pnpm install
pnpm dev          # http://localhost:4321/reel-docs/  (hot reload, for working on UI)
pnpm build        # static site into dist/
pnpm preview      # serve dist/ at http://localhost:4321/reel-docs/
```

- The site lives under the base path `/reel-docs` (set in `astro.config.mjs`). Change it if the repo or domain changes.
- Landing page: `src/pages/index.astro`, styles `src/styles/landing.css`.
- Docs pages: `src/content/docs/`. Sidebar: `astro.config.mjs`.
- Benchmark numbers on the landing page: `src/data/benchmark.json`.
- Demo video: `public/media/dashboard.mp4` and `public/media/dashboard-poster.jpg`. Replace both with your own recording.
- GitHub Pages: `.github/workflows/pages.yml` deploys on push to `main`. Create the GitHub repo, push, and enable
  Pages with source "GitHub Actions".

## Untested

- Caddy compose: never started.
- `docker/ec2-user-data.sh` (EC2 boot script): syntax-checked only, never run on EC2.
- `examples/aws/` (CloudWatch agent, IAM policy, alarms): never run against real AWS.
- The quickstart on the docs site uses `ghcr.io/ferhatmedtahar/reel`. That image is not published. Until it is,
  use `build` as shown above.
