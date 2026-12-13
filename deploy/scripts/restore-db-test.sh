#!/usr/bin/env bash
# Restore a gzip dump into a temporary database on the same Postgres, then drop it.
# Never writes to the live database name. Safe to run while the game is up.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${DEPLOY_DIR}/docker-compose.yml}"
ENV_FILE="${ENV_FILE:-${DEPLOY_DIR}/.env.production}"
BACKUP_DIR="${BACKUP_DIR:-${DEPLOY_DIR}/backups}"
COMPOSE_PROJECT="${COMPOSE_PROJECT_NAME:-h4ck}"
TEST_DB="${TEST_DB:-h4ck_restore_test}"
DUMP_FILE="${1:-}"

if [[ ! "${TEST_DB}" =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ ]]; then
  echo "TEST_DB must be a simple SQL identifier" >&2
  exit 1
fi

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "Missing env file: ${ENV_FILE}" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

POSTGRES_USER="${POSTGRES_USER:-h4ck}"
POSTGRES_DB="${POSTGRES_DB:-h4ck}"

if [[ "${TEST_DB}" == "${POSTGRES_DB}" ]]; then
  echo "Refusing to use the live database name as TEST_DB" >&2
  exit 1
fi

if [[ -z "${DUMP_FILE}" ]]; then
  DUMP_FILE="$(ls -1t "${BACKUP_DIR}"/h4ck-*.sql.gz 2>/dev/null | head -n 1 || true)"
fi
if [[ -z "${DUMP_FILE}" || ! -f "${DUMP_FILE}" ]]; then
  echo "No dump file found. Pass a path or run backup-db.sh first." >&2
  exit 1
fi

compose() {
  docker compose \
    -p "${COMPOSE_PROJECT}" \
    --env-file "${ENV_FILE}" \
    -f "${COMPOSE_FILE}" \
    exec -T postgres \
    "$@"
}

psql_live() {
  compose psql -U "${POSTGRES_USER}" -d postgres -v ON_ERROR_STOP=1 "$@"
}

echo "Restore test dump: ${DUMP_FILE}"
echo "Temporary database: ${TEST_DB} (live stays ${POSTGRES_DB})"

psql_live -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${TEST_DB}' AND pid <> pg_backend_pid();" >/dev/null
psql_live -c "DROP DATABASE IF EXISTS ${TEST_DB};"
psql_live -c "CREATE DATABASE ${TEST_DB} OWNER ${POSTGRES_USER};"

set +e
gunzip -c "${DUMP_FILE}" | compose psql -U "${POSTGRES_USER}" -d "${TEST_DB}" -v ON_ERROR_STOP=1 >/tmp/h4ck-restore-test.psql.log 2>&1
RESTORE_RC=$?
set -e

if [[ "${RESTORE_RC}" -ne 0 ]]; then
  echo "Restore failed. Last lines:" >&2
  tail -n 30 /tmp/h4ck-restore-test.psql.log >&2
  psql_live -c "DROP DATABASE IF EXISTS ${TEST_DB};" || true
  exit 1
fi

ACCOUNTS="$(compose psql -U "${POSTGRES_USER}" -d "${TEST_DB}" -Atc "SELECT count(*) FROM accounts;")"
MIGRATIONS="$(compose psql -U "${POSTGRES_USER}" -d "${TEST_DB}" -Atc "SELECT count(*) FROM schema_migrations;")"
LATEST="$(compose psql -U "${POSTGRES_USER}" -d "${TEST_DB}" -Atc "SELECT id FROM schema_migrations ORDER BY id DESC LIMIT 1;")"
LIVE_ACCOUNTS="$(compose psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -Atc "SELECT count(*) FROM accounts;")"

psql_live -c "DROP DATABASE IF EXISTS ${TEST_DB};"

echo "Restore test OK"
echo "  dump_accounts=${ACCOUNTS}"
echo "  live_accounts=${LIVE_ACCOUNTS}"
echo "  schema_migrations=${MIGRATIONS}"
echo "  latest_migration=${LATEST}"
if [[ "${ACCOUNTS}" != "${LIVE_ACCOUNTS}" ]]; then
  echo "Note: dump account count differs from live (dump is a point in time)."
fi
