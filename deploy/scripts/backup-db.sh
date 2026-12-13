#!/usr/bin/env bash
# Daily Postgres backup for the production compose stack.
# Example crontab (host): 15 3 * * * /opt/h4ck/deploy/scripts/backup-db.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${DEPLOY_DIR}/docker-compose.yml}"
ENV_FILE="${ENV_FILE:-${DEPLOY_DIR}/.env.production}"
BACKUP_DIR="${BACKUP_DIR:-${DEPLOY_DIR}/backups}"
# CHOICE: keep 14 days of gzip dumps on the host (about 1 MB each today).
RETENTION_DAYS="${RETENTION_DAYS:-14}"
# CHOICE: abort if the backup filesystem has less than 2 GB free.
MIN_FREE_MB="${MIN_FREE_MB:-2048}"
COMPOSE_PROJECT="${COMPOSE_PROJECT_NAME:-h4ck}"

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "Missing env file: ${ENV_FILE}" >&2
  exit 1
fi

# shellcheck disable=SC1090
set -a
source "${ENV_FILE}"
set +a

POSTGRES_USER="${POSTGRES_USER:-h4ck}"
POSTGRES_DB="${POSTGRES_DB:-h4ck}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "${BACKUP_DIR}"
FREE_MB="$(df -Pm "${BACKUP_DIR}" | awk 'NR==2 {print $4}')"
if [[ -z "${FREE_MB}" || "${FREE_MB}" -lt "${MIN_FREE_MB}" ]]; then
  echo "Not enough free disk for backup: ${FREE_MB:-unknown} MB (need ${MIN_FREE_MB} MB)" >&2
  exit 1
fi
OUT_FILE="${BACKUP_DIR}/h4ck-${STAMP}.sql.gz"

echo "Writing backup to ${OUT_FILE}"
docker compose \
  -p "${COMPOSE_PROJECT}" \
  --env-file "${ENV_FILE}" \
  -f "${COMPOSE_FILE}" \
  exec -T postgres \
  pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --clean --if-exists \
  | gzip -c > "${OUT_FILE}"

find "${BACKUP_DIR}" -type f -name 'h4ck-*.sql.gz' -mtime "+${RETENTION_DAYS}" -delete
echo "Backup complete ($(du -h "${OUT_FILE}" | awk '{print $1}'))"
