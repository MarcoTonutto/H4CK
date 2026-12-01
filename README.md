# H4CK / Future Hackers

Alpha for the shared MMO “OS” game (server-authoritative).

**Stack:** TypeScript monorepo — React + Vite PWA (`apps/web`), Node + Fastify (`apps/server`), PostgreSQL, Redis.

UI copy is **English**. This repo does not include VPS deploy yet.

## Prerequisites

- Node.js **20+**
- Docker (for Postgres + Redis in development) — or local Postgres/Redis with the same URLs as `.env.example`

## Quick start

One command (recommended):

```bash
npm run dev
```

That runs `scripts/dev.sh`: creates `.env` if missing, starts Postgres + Redis via `docker compose`, `npm install`, migrations, then API + web together.

- Web: [http://localhost:5173](http://localhost:5173) — use **`localhost`**, not `127.0.0.1` (`CORS_ORIGIN` defaults to `http://localhost:5173`)
- API: [http://localhost:3001](http://localhost:3001)
- Health: [http://localhost:3001/health](http://localhost:3001/health)
- Global clock: [http://localhost:3001/api/clock](http://localhost:3001/api/clock)

The Vite dev server proxies `/api`, `/health`, and `/ws` to the API (leave `VITE_API_URL` empty in the web app so the proxy + cookies stay same-origin).

Flags for the one-shot script:

| Flag | Effect |
|------|--------|
| `SKIP_DOCKER=1` | Skip compose; you already have Postgres/Redis matching `.env` |
| `SKIP_INSTALL=1` | Skip `npm install` |
| `SKIP_MIGRATE=1` | Skip migrations |

Example: `SKIP_DOCKER=1 npm run dev`

Manual steps (same as the script, if you prefer):

```bash
docker compose up -d
cp .env.example .env   # script also links apps/server/.env → root .env
npm install
npm run db:migrate
npm run dev:server     # terminal 1
npm run dev:web        # terminal 2
# or: npm run dev:apps  # both apps only, no infra
```

No Docker? Install Docker Desktop / Engine, **or** run local Postgres + Redis with the URLs in `.env.example`, then `SKIP_DOCKER=1 npm run dev`.

## What’s in this slice

1. **Monorepo** workspaces: `apps/web`, `apps/server`, `packages/shared`
2. **Postgres** schema + migrations `001`–`004` + **Redis** client ready
3. **Auth stub**: email + password (httpOnly session cookie); OAuth Google/Apple routes return `501` hooks
4. **Global clock** UTC at `GET /api/clock` (game midnight = `00:00 UTC`)
5. **WorkWorkWork** — 5 jobs, one active job, server-side salary (full on login day / 30% absence at midnight UTC, cap 30 days)
6. **MoneyBank** — balance + ledger movements
7. **Store** — free MVP installs (MoneyBank, WorkWorkWork, H4CK, ServerHub); **UserFaces** preinstalled; **BigBlackMarket** paid gate **100000** (listings stub)
8. **ServerHub** — no server → cap **100**, ~**8h** placeholder; first server **1000** → cap **1000**, times ÷~**3**; **Backup** **10000** snapshot
9. **Memory full** blocks Steal data / new Backup / buy data (`POST /api/h4ck/steal-data`, `/api/serverhub/backup`, `/api/market/buy-data`)
10. **UserFaces** — unique nick (case-insensitive), profile bio, DM chat over **WebSocket** (`/ws`) + REST fallback; mute / block / report (report = log only). **No feed** in alpha
11. **OS shell** wires UserFaces, Store, ServerHub, BigBlackMarket stub, Work, MoneyBank; home shows installed apps only
12. This README

Next slices follow architecture §10 (H4CK loop → Gambero → …).

### Verify UserFaces (manual)

1. Register two accounts, open **UserFaces**, claim distinct nicks.
2. **Find** → search peer nick → **Message** → send from both clients (WS connected).
3. **Mute** peer → their new messages hide in history; **Unmute** restores.
4. **Block** → conversation disappears / send fails both ways; **Unblock** from Profile.
5. **Report** writes a row (no moderation UI yet).
6. Smoke: `npm run test:smoke` (includes `userfaces`).

### Design choices (simple defaults)

- Nick: `3–24` `[A-Za-z0-9_]`, UNIQUE on `lower(nick)`; editable if free.
- Chat: 1:1 DMs only; rate limit 1 msg/s; body max 500.
- Mute = hide peer messages for you; block = mutual send deny + hide thread.
- WS hub is in-process (single Node); Redis pub/sub later if multi-node.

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
| `GET` | `/api/userfaces/me` | Own profile + muted/blocked nicks |
| `PUT` | `/api/userfaces/me` | `{ nick, bio? }` claim/update |
| `GET` | `/api/userfaces/search?q=` | Nick prefix search |
| `GET` | `/api/userfaces/profile/:nick` | Public profile |
| `GET/POST` | `/api/userfaces/conversations` | List / open DM by nick |
| `GET/POST` | `/api/userfaces/conversations/:id/messages` | History / send (HTTP) |
| `POST/DELETE` | `/api/userfaces/mute` | Mute / unmute by nick |
| `POST/DELETE` | `/api/userfaces/block` | Block / unblock by nick |
| `POST` | `/api/userfaces/report` | `{ nick, reason, note?, messageId? }` |
| `WS` | `/ws` | Session cookie auth; `chat.send` / `chat.message` |

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | One-shot: compose + env + install + migrate + API + web (`scripts/dev.sh`) |
| `npm run dev:apps` | API + web only (infra already up) |
| `npm run dev:web` | Vite PWA client |
| `npm run dev:server` | Fastify API (tsx watch) |
| `npm run db:migrate` | Apply SQL migrations (`001`…`004`, …) |
| `npm run typecheck` | Typecheck all workspaces |
| `npm run build` | Build workspaces |
| `npm run test:smoke` | Work/Money + Store/ServerHub + UserFaces smokes |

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
