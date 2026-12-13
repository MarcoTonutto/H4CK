#!/usr/bin/env bash
# Copy the newest local gzip dump to an external location chosen by Marco.
# This script is ready but must not be enabled in cron until BACKUP_OFFSITE_URI is set.
#
# URI shapes:
#   rclone:<remote>/<path>     needs rclone installed and `rclone config`
#   rsync:<user@host>:<path>   needs SSH access from this host to that destination
#
# Example (do not run until Marco fills the URI):
#   BACKUP_OFFSITE_URI=rclone:b2:h4ck-backups ./backup-offsite.sh
#   BACKUP_OFFSITE_URI=rsync:marco@backup.example:/data/h4ck ./backup-offsite.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-${DEPLOY_DIR}/backups}"
URI="${BACKUP_OFFSITE_URI:-}"

if [[ -z "${URI}" ]]; then
  echo "backup-offsite: BACKUP_OFFSITE_URI is empty. Nothing copied (expected until Marco chooses a service)."
  exit 0
fi

DUMP_FILE="$(ls -1t "${BACKUP_DIR}"/h4ck-*.sql.gz 2>/dev/null | head -n 1 || true)"
if [[ -z "${DUMP_FILE}" ]]; then
  echo "backup-offsite: no local dump to copy" >&2
  exit 1
fi

echo "backup-offsite: copying ${DUMP_FILE} via ${URI%%:*}"

case "${URI}" in
  rclone:*)
    DEST="${URI#rclone:}"
    if ! command -v rclone >/dev/null 2>&1; then
      echo "backup-offsite: rclone is not installed on this host" >&2
      exit 1
    fi
    rclone copyto "${DUMP_FILE}" "${DEST}/$(basename "${DUMP_FILE}")" --checksum
    ;;
  rsync:*)
    DEST="${URI#rsync:}"
    rsync -az --chmod=600 "${DUMP_FILE}" "${DEST}/"
    ;;
  *)
    echo "backup-offsite: unknown URI scheme. Use rclone: or rsync:" >&2
    exit 1
    ;;
esac

echo "backup-offsite: done"
