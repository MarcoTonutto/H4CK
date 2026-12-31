#!/usr/bin/env bash
# Host-side health snapshot: public /health, disk, memory, load, sign-ups, 5xx.
# Writes one readable line. No paid external service.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${DEPLOY_DIR}/docker-compose.yml}"
ENV_FILE="${ENV_FILE:-${DEPLOY_DIR}/.env.production}"
LOG_DIR="${LOG_DIR:-${DEPLOY_DIR}/logs}"
COMPOSE_PROJECT="${COMPOSE_PROJECT_NAME:-h4ck}"
WINDOW="${MONITOR_WINDOW:-5m}"

# CHOICE thresholds (warn / fail). Tune here, not in the game code.
DISK_WARN_PCT="${DISK_WARN_PCT:-80}"
DISK_FAIL_PCT="${DISK_FAIL_PCT:-90}"
MEM_WARN_MB="${MEM_WARN_MB:-512}"
MEM_FAIL_MB="${MEM_FAIL_MB:-256}"
LOAD_WARN_MULT="${LOAD_WARN_MULT:-2}"
HTTP5XX_WARN="${HTTP5XX_WARN:-20}"
HTTP5XX_FAIL="${HTTP5XX_FAIL:-50}"

mkdir -p "${LOG_DIR}"
STAMP="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
STATUS="ok"
REASONS=()

note() {
  local level="$1"
  local msg="$2"
  REASONS+=("${level}:${msg}")
  if [[ "${level}" == "fail" && "${STATUS}" != "fail" ]]; then
    STATUS="fail"
  elif [[ "${level}" == "warn" && "${STATUS}" == "ok" ]]; then
    STATUS="warn"
  fi
}

DOMAIN=""
POSTGRES_USER="h4ck"
POSTGRES_DB="h4ck"
if [[ -f "${ENV_FILE}" ]]; then
  # First hostname only when DOMAIN is a comma-separated Caddy list.
  # Strip wrapping quotes: backup-db.sh sources this file, so DOMAIN is quoted
  # when the list contains a space after the comma.
  DOMAIN="$(awk -F= '/^DOMAIN=/{print $2; exit}' "${ENV_FILE}" | cut -d, -f1 | tr -d "[:space:]\"'")"
  POSTGRES_USER="$(awk -F= '/^POSTGRES_USER=/{print $2; exit}' "${ENV_FILE}")"
  POSTGRES_DB="$(awk -F= '/^POSTGRES_DB=/{print $2; exit}' "${ENV_FILE}")"
  POSTGRES_USER="${POSTGRES_USER:-h4ck}"
  POSTGRES_DB="${POSTGRES_DB:-h4ck}"
fi
DOMAIN="${DOMAIN:-futureh4ck.duckdns.org}"

HEALTH_BODY=""
HEALTH_CODE="000"
set +e
HEALTH_BODY="$(curl -fsS --max-time 8 "https://${DOMAIN}/health" 2>/dev/null)"
HEALTH_CODE="$?"
set -e
if [[ "${HEALTH_CODE}" -ne 0 ]]; then
  HEALTH="unreachable"
  note fail "health_unreachable"
elif [[ "${HEALTH_BODY}" == '{"status":"ok"}' ]]; then
  HEALTH="ok"
else
  HEALTH="unexpected"
  note fail "health_body"
fi

DISK_PCT="$(df -P / | awk 'NR==2 {gsub("%","",$5); print $5}')"
DISK_AVAIL_KB="$(df -P / | awk 'NR==2 {print $4}')"
DISK_AVAIL_GB="$(awk -v k="${DISK_AVAIL_KB}" 'BEGIN { printf "%.1f", k/1024/1024 }')"
if [[ "${DISK_PCT}" -ge "${DISK_FAIL_PCT}" ]]; then
  note fail "disk"
elif [[ "${DISK_PCT}" -ge "${DISK_WARN_PCT}" ]]; then
  note warn "disk"
fi

MEM_AVAIL_MB="$(awk '/MemAvailable:/ {printf "%d", $2/1024}' /proc/meminfo)"
if [[ "${MEM_AVAIL_MB}" -le "${MEM_FAIL_MB}" ]]; then
  note fail "memory"
elif [[ "${MEM_AVAIL_MB}" -le "${MEM_WARN_MB}" ]]; then
  note warn "memory"
fi

LOAD="$(awk '{print $1}' /proc/loadavg)"
NPROC="$(nproc)"
LOAD_WARN="$(awk -v n="${NPROC}" -v m="${LOAD_WARN_MULT}" 'BEGIN { print n*m }')"
if awk -v l="${LOAD}" -v w="${LOAD_WARN}" 'BEGIN { exit !(l+0 > w+0) }'; then
  note warn "load"
fi

ACCOUNTS="?"
ACCOUNTS_24H="?"
if command -v docker >/dev/null 2>&1 && [[ -f "${ENV_FILE}" ]]; then
  set +e
  ACCOUNTS="$(
    docker compose -p "${COMPOSE_PROJECT}" --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" \
      exec -T postgres psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -Atc \
      "SELECT count(*) FROM accounts;" 2>/dev/null
  )"
  ACCOUNTS_24H="$(
    docker compose -p "${COMPOSE_PROJECT}" --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" \
      exec -T postgres psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -Atc \
      "SELECT count(*) FROM accounts WHERE created_at >= now() - interval '24 hours';" 2>/dev/null
  )"
  set -e
  if [[ ! "${ACCOUNTS}" =~ ^[0-9]+$ ]]; then
    ACCOUNTS="error"
    note warn "accounts_query"
  fi
  if [[ ! "${ACCOUNTS_24H}" =~ ^[0-9]+$ ]]; then
    ACCOUNTS_24H="error"
  fi
fi

HTTP5XX="0"
if command -v docker >/dev/null 2>&1 && [[ -f "${ENV_FILE}" ]]; then
  set +e
  HTTP5XX="$(
    docker compose -p "${COMPOSE_PROJECT}" --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" \
      logs caddy --since "${WINDOW}" 2>/dev/null \
      | grep -cE '"status": 5[0-9][0-9]' || true
  )"
  set -e
  HTTP5XX="${HTTP5XX:-0}"
  if [[ "${HTTP5XX}" -ge "${HTTP5XX_FAIL}" ]]; then
    note fail "http5xx"
  elif [[ "${HTTP5XX}" -ge "${HTTP5XX_WARN}" ]]; then
    note warn "http5xx"
  fi
fi

REASON_STR="none"
if [[ "${#REASONS[@]}" -gt 0 ]]; then
  REASON_STR="$(IFS=','; echo "${REASONS[*]}")"
fi

LINE="${STAMP} status=${STATUS} health=${HEALTH} disk_pct=${DISK_PCT} disk_avail_gb=${DISK_AVAIL_GB} mem_avail_mb=${MEM_AVAIL_MB} load=${LOAD} nproc=${NPROC} accounts=${ACCOUNTS} accounts_24h=${ACCOUNTS_24H} http5xx_${WINDOW}=${HTTP5XX} reasons=${REASON_STR}"
echo "${LINE}"
printf '%s\n' "${LINE}" > "${LOG_DIR}/monitor.last"
