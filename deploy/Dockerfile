# syntax=docker/dockerfile:1
# Multi-stage production images for H4CK (server API + static web for Caddy).

ARG NODE_VERSION=22

# -----------------------------------------------------------------------------
# Dependencies
# -----------------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

RUN npm ci

# -----------------------------------------------------------------------------
# Build shared + server + web
# -----------------------------------------------------------------------------
FROM deps AS build
WORKDIR /app

COPY packages/shared packages/shared
COPY apps/server apps/server
COPY apps/web apps/web
COPY deploy/scripts/point-shared-to-dist.mjs deploy/scripts/point-shared-to-dist.mjs

RUN npm run build -w @h4ck/shared \
  && node deploy/scripts/point-shared-to-dist.mjs \
  && npm run build -w @h4ck/server

# Same-origin browser deploy: leave VITE_API_URL empty so /api and /ws stay
# on the public domain (Caddy reverse-proxies them). Android APKs set the URL
# at Capacitor build time instead.
ARG VITE_API_URL=
ENV VITE_API_URL=${VITE_API_URL}
# Optional stamp for /version.json + client __H4CK_BUILD_ID__ (defaults in Vite plugin).
ARG H4CK_BUILD_ID=
ENV H4CK_BUILD_ID=${H4CK_BUILD_ID}
RUN npm run build -w @h4ck/web

# -----------------------------------------------------------------------------
# Production server runtime
# -----------------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS server
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001

COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY --from=build /app/packages/shared/package.json packages/shared/package.json
COPY --from=build /app/packages/shared/dist packages/shared/dist

# Install production deps for the API workspace (web package.json satisfies
# the workspace glob but is not needed at runtime).
RUN npm ci --omit=dev -w @h4ck/server -w @h4ck/shared \
  && npm cache clean --force

COPY --from=build /app/apps/server/dist apps/server/dist
COPY deploy/scripts/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh \
  && chown -R node:node /app

USER node
WORKDIR /app/apps/server
EXPOSE 3001
ENTRYPOINT ["/entrypoint.sh"]

# -----------------------------------------------------------------------------
# Caddy image with baked web assets
# -----------------------------------------------------------------------------
FROM caddy:2.9-alpine AS web
COPY --from=build /app/apps/web/dist /srv/web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
EXPOSE 80 443
