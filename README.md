# H4CK / Future Hackers

Alpha skeleton for the shared MMO “OS” game (server-authoritative).

**Stack:** TypeScript monorepo — React + Vite PWA (`apps/web`), Node + Fastify (`apps/server`), PostgreSQL, Redis.

UI copy is **English**. This repo does not include VPS deploy yet.

## Prerequisites

- Node.js **20+**
- Docker (for Postgres + Redis in development)

## Quick start

```bash
# 1) Infra
docker compose up -d

# 2) Env
cp .env.example .env
# Optional: also copy into apps if you prefer local overrides
# cp .env.example apps/server/.env

# 3) Install
npm install

# 4) Migrate
npm run db:migrate

# 5) Run API + web (two terminals)
npm run dev:server
npm run dev:web
```

- Web: [http://localhost:5173](http://localhost:5173)
- API: [http://localhost:3001](http://localhost:3001)
- Health: [http://localhost:3001/health](http://localhost:3001/health)
- Global clock: [http://localhost:3001/api/clock](http://localhost:3001/api/clock)

The Vite dev server proxies `/api` and `/health` to the API.

## What’s in this slice

1. **Monorepo** workspaces: `apps/web`, `apps/server`, `packages/shared`
2. **Postgres** minimal schema (`accounts`, `sessions`, `player_state`) + **Redis** client ready
3. **Auth stub**: email + password (httpOnly session cookie); OAuth Google/Apple routes return `501` hooks
4. **Global clock** UTC exposed at `GET /api/clock` (game midnight = `00:00 UTC`)
5. **OS shell** mobile-first home + status-bar clock + stub app icons (UserFaces, Store, MoneyBank, WorkWorkWork, H4CK, ServerHub)
6. This README

Next slices follow architecture §10 (player state core → MoneyBank/Work → …).

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev:web` | Vite PWA client |
| `npm run dev:server` | Fastify API (tsx watch) |
| `npm run db:migrate` | Apply SQL schema |
| `npm run typecheck` | Typecheck all workspaces |
| `npm run build` | Build workspaces |

## Environment

See `.env.example`:

| Variable | Default |
|----------|---------|
| `DATABASE_URL` | `postgres://h4ck:h4ck@localhost:5432/h4ck` |
| `REDIS_URL` | `redis://localhost:6379` |
| `PORT` | `3001` |
| `CORS_ORIGIN` | `http://localhost:5173` |
| `SESSION_SECRET` | change in production |
| `VITE_API_URL` | empty (use Vite proxy in dev) |
