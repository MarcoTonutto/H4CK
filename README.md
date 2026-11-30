# H4CK / Future Hackers

Alpha for the shared MMO “OS” game (server-authoritative).

**Stack:** TypeScript monorepo — React + Vite PWA (`apps/web`), Node + Fastify (`apps/server`), PostgreSQL, Redis.

UI copy is **English**. This repo does not include VPS deploy yet.

## Prerequisites

- Node.js **20+**
- Docker (for Postgres + Redis in development) — or local Postgres/Redis with the same URLs as `.env.example`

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
2. **Postgres** schema + migrations `001`–`003` + **Redis** client ready
3. **Auth stub**: email + password (httpOnly session cookie); OAuth Google/Apple routes return `501` hooks
4. **Global clock** UTC at `GET /api/clock` (game midnight = `00:00 UTC`)
5. **WorkWorkWork** — 5 jobs, one active job, server-side salary (full on login day / 30% absence at midnight UTC, cap 30 days)
6. **MoneyBank** — balance + ledger movements
7. **Store** — free MVP installs (MoneyBank, WorkWorkWork, H4CK, ServerHub); **UserFaces** preinstalled; **BigBlackMarket** paid gate **100000** (listings stub)
8. **ServerHub** — no server → cap **100**, ~**8h** placeholder; first server **1000** → cap **1000**, times ÷~**3**; **Backup** **10000** snapshot
9. **Memory full** blocks Steal data / new Backup / buy data (`POST /api/h4ck/steal-data`, `/api/serverhub/backup`, `/api/market/buy-data`)
10. **OS shell** wires Store (showcase), ServerHub (rack), BigBlackMarket stub, Work, MoneyBank; home shows installed apps only
11. This README

Next slices follow architecture §10 (UserFaces chat → H4CK loop → …).

## API (this slice)

| Method | Path | Notes |
|--------|------|-------|
| `GET` | `/api/work` | Job catalog + employment status |
| `POST` | `/api/work/take` | `{ jobId }` — switch/take job (one active) |
| `POST` | `/api/work/quit` | Leave current job |
| `GET` | `/api/bank` | Balance + recent ledger |
| `GET` | `/api/store` | Catalog + install state + money/memory |
| `POST` | `/api/store/install` | `{ appId }` — free core or BigBlackMarket 100000 |
| `GET` | `/api/serverhub` | Rack status (requires ServerHub installed) |
| `POST` | `/api/serverhub/buy-server` | First server 1000 |
| `POST` | `/api/serverhub/backup` | Snapshot 10000; blocked if memory full |
| `GET` | `/api/memory` | Cap / used / full + blocked actions |
| `POST` | `/api/h4ck/steal-data` | Memory gate hook (H4CK job deferred) |
| `GET` | `/api/market` | BigBlackMarket stub listings |
| `POST` | `/api/market/buy-data` | Buy-data memory gate (P2P deferred) |

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev:web` | Vite PWA client |
| `npm run dev:server` | Fastify API (tsx watch) |
| `npm run db:migrate` | Apply SQL migrations (`001`, `002`, `003`, …) |
| `npm run typecheck` | Typecheck all workspaces |
| `npm run build` | Build workspaces |
| `npm run test:smoke` | Work/Money + Store/ServerHub/memory smokes |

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
