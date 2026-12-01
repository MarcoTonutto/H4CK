#!/usr/bin/env bash
# One-shot local bootstrap: Postgres/Redis (compose) + migrate + API + web.
# Usage (from repo root):
#   npm run dev
#   ./scripts/dev.sh
#
# Optional env flags:
#   SKIP_DOCKER=1   — skip compose (use your own Postgres/Redis matching .env)
#   SKIP_INSTALL=1  — skip npm install
#   SKIP_MIGRATE=1  — skip db migrations
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

log() { printf '==> %s\n' "$*"; }
warn() { printf '!!  %s\n' "$*" >&2; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

compose() {
  if docker compose version >/dev/null 2>&1; then
    docker compose "$@"
  elif command -v docker-compose >/dev/null 2>&1; then
    docker-compose "$@"
  else
    return 127
  fi
}

ensure_env() {
  if [[ ! -f "$ROOT/.env" ]]; then
    [[ -f "$ROOT/.env.example" ]] || die "Missing .env.example"
    cp "$ROOT/.env.example" "$ROOT/.env"
    log "Created .env from .env.example"
  else
    log ".env already present"
  fi

  # dotenv loads from package cwd (apps/server) when npm -w runs the API
  if [[ ! -f "$ROOT/apps/server/.env" && ! -L "$ROOT/apps/server/.env" ]]; then
    ln -s ../../.env "$ROOT/apps/server/.env"
    log "Linked apps/server/.env → root .env"
  fi
}

start_infra() {
  if [[ "${SKIP_DOCKER:-}" == "1" ]]; then
    warn "SKIP_DOCKER=1 — expecting Postgres/Redis already on DATABASE_URL / REDIS_URL"
    return 0
  fi

  if ! command -v docker >/dev/null 2>&1; then
    die "Docker not found. Install Docker, or run with SKIP_DOCKER=1 if Postgres/Redis are already local.
  See docker-compose.yml (postgres:5432, redis:6379) and .env.example."
  fi

  if ! compose version >/dev/null 2>&1 && ! command -v docker-compose >/dev/null 2>&1; then
    die "Neither 'docker compose' nor 'docker-compose' is available."
  fi

  log "Starting Postgres + Redis (docker compose)"
  compose up -d

  log "Waiting for Postgres to accept connections"
  local ready=0
  for _ in $(seq 1 60); do
    if compose exec -T postgres pg_isready -U h4ck -d h4ck >/dev/null 2>&1; then
      ready=1
      break
    fi
    sleep 1
  done
  [[ "$ready" -eq 1 ]] || die "Postgres did not become ready in time"

  log "Waiting for Redis ping"
  ready=0
  for _ in $(seq 1 30); do
    if compose exec -T redis redis-cli ping 2>/dev/null | grep -q PONG; then
      ready=1
      break
    fi
    sleep 1
  done
  [[ "$ready" -eq 1 ]] || die "Redis did not become ready in time"
}

install_deps() {
  if [[ "${SKIP_INSTALL:-}" == "1" ]]; then
    warn "SKIP_INSTALL=1 — skipping npm install"
    return 0
  fi
  if [[ ! -d "$ROOT/node_modules" ]]; then
    log "npm install (first run)"
    npm install
  else
    log "node_modules present — npm install (idempotent)"
    npm install
  fi
}

migrate() {
  if [[ "${SKIP_MIGRATE:-}" == "1" ]]; then
    warn "SKIP_MIGRATE=1 — skipping migrations"
    return 0
  fi
  log "Applying DB migrations"
  npm run db:migrate
}

SERVER_PID=""
WEB_PID=""

cleanup() {
  local code=$?
  if [[ -n "$SERVER_PID" ]] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
  fi
  if [[ -n "$WEB_PID" ]] && kill -0 "$WEB_PID" 2>/dev/null; then
    kill "$WEB_PID" 2>/dev/null || true
  fi
  wait 2>/dev/null || true
  exit "$code"
}

start_apps() {
  log "Starting API ( :3001 ) and web ( :5173 )"
  log "Open http://localhost:5173 (not 127.0.0.1 — CORS_ORIGIN defaults to localhost)"
  log "Ctrl+C stops both processes (compose keeps running: docker compose down to stop DB)"

  trap cleanup EXIT INT TERM

  npm run dev:server &
  SERVER_PID=$!
  npm run dev:web &
  WEB_PID=$!

  # Prefer exiting if either child dies
  while kill -0 "$SERVER_PID" 2>/dev/null && kill -0 "$WEB_PID" 2>/dev/null; do
    sleep 1
  done

  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    wait "$SERVER_PID" || true
    die "API process exited unexpectedly"
  fi
  if ! kill -0 "$WEB_PID" 2>/dev/null; then
    wait "$WEB_PID" || true
    die "Web process exited unexpectedly"
  fi
}

main() {
  log "H4CK one-shot dev @ $ROOT"
  ensure_env
  start_infra
  install_deps
  migrate
  start_apps
}

main "$@"
