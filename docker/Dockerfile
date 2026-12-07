# syntax=docker/dockerfile:1

# ---- Stage 1: install and build every workspace ----
FROM node:22-bookworm AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo

# Manifests first so the install layer is cached until dependencies change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/dashboard/package.json apps/dashboard/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

COPY tsconfig.base.json vite.config.ts ./
COPY packages packages
COPY apps apps
RUN pnpm --filter @app/dashboard build && pnpm --filter @app/server build
# Production-only dependencies for the server, native modules already compiled.
RUN pnpm --filter @app/server deploy --prod --legacy /prod/server

# ---- Stage 2: small runtime image ----
FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data PUBLIC_DIR=/app/public
WORKDIR /app
COPY --from=build --chown=node:node /prod/server/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/apps/server/dist ./dist
COPY --from=build --chown=node:node /repo/apps/server/drizzle ./drizzle
COPY --from=build --chown=node:node /repo/apps/dashboard/dist ./public
# Created and owned by `node` so a fresh named volume mounted here is writable.
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/main.mjs"]
