#!/usr/bin/env bash
# Update DuckDNS A record to this host's public IPv4.
# Token lives only in deploy/.env.duckdns on the server (never in git).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${DUCKDNS_ENV_FILE:-${DEPLOY_DIR}/.env.duckdns}"

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) duckdns=missing_env file=${ENV_FILE}" >&2
  exit 1
fi

# shellcheck disable=SC1090
set -a
source "${ENV_FILE}"
set +a

DOMAINS="${DUCKDNS_DOMAINS:-}"
TOKEN="${DUCKDNS_TOKEN:-}"
if [[ -z "${DOMAINS}" || -z "${TOKEN}" ]]; then
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) duckdns=missing_vars" >&2
  exit 1
fi

IP="$(curl -4 -fsS --max-time 15 https://ifconfig.me/ip)"
if [[ ! "${IP}" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) duckdns=bad_ip value=${IP}" >&2
  exit 1
fi

# Never print the token. Response is OK / KO only.
RESP="$(curl -fsS --max-time 15 \
  "https://www.duckdns.org/update?domains=${DOMAINS}&token=${TOKEN}&ip=${IP}")"
echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) duckdns=${RESP} ip=${IP} domains=${DOMAINS}"
if [[ "${RESP}" != "OK" ]]; then
  exit 1
fi
