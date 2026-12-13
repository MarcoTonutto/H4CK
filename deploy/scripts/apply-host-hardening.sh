#!/usr/bin/env bash
# Apply SSH, fail2ban, IPv6 filter, unattended upgrades, docker log defaults, cron.
# Safe to re-run. Does not restart Docker (that would bounce the game).
# SSH: keep an already-open session before running; this script reloads sshd, it does not restart it.
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run with sudo: sudo $0" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOST_DIR="$(cd "${SCRIPT_DIR}/../host" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_ROOT="/root/h4ck-hardening-backup-${STAMP}"
mkdir -p "${BACKUP_ROOT}"

echo "Backups of host files: ${BACKUP_ROOT}"
cp -a /etc/ssh/sshd_config "${BACKUP_ROOT}/sshd_config"
if [[ -d /etc/ssh/sshd_config.d ]]; then
  cp -a /etc/ssh/sshd_config.d "${BACKUP_ROOT}/sshd_config.d"
fi
iptables-save > "${BACKUP_ROOT}/rules.v4"
ip6tables-save > "${BACKUP_ROOT}/rules.v6"
echo "Rollback SSH: sudo cp ${BACKUP_ROOT}/sshd_config /etc/ssh/sshd_config && sudo rm -f /etc/ssh/sshd_config.d/50-h4ck-hardening.conf && sudo systemctl reload ssh"
echo "Rollback packet filter: sudo iptables-restore < ${BACKUP_ROOT}/rules.v4 && sudo ip6tables-restore < ${BACKUP_ROOT}/rules.v6 && sudo netfilter-persistent save"

install -d -m 0755 -o ubuntu -g ubuntu "${DEPLOY_DIR}/logs"
install -d -m 0755 -o ubuntu -g ubuntu "${DEPLOY_DIR}/backups"
chmod 0755 "${SCRIPT_DIR}/backup-db.sh" "${SCRIPT_DIR}/restore-db-test.sh" \
  "${SCRIPT_DIR}/backup-offsite.sh" "${SCRIPT_DIR}/monitor.sh" \
  "${SCRIPT_DIR}/apply-host-hardening.sh"

# --- SSH drop-in (keys only, no root password/key login) ---
install -m 0644 "${HOST_DIR}/sshd-h4ck.conf" /etc/ssh/sshd_config.d/50-h4ck-hardening.conf
sshd -t
systemctl reload ssh
echo "sshd reloaded with 50-h4ck-hardening.conf"

# --- fail2ban for SSH only (no address allow-list) ---
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y fail2ban
install -m 0644 "${HOST_DIR}/fail2ban-sshd.local" /etc/fail2ban/jail.d/sshd.local
systemctl enable --now fail2ban
systemctl restart fail2ban
sleep 1
fail2ban-client status sshd || fail2ban-client status

# --- rpcbind is unused by this stack and listens on all addresses ---
systemctl disable --now rpcbind.socket rpcbind.service 2>/dev/null || true
systemctl mask rpcbind.socket rpcbind.service 2>/dev/null || true

# --- IPv6 INPUT: same public ports as IPv4 (22, 80, 443). Keep ICMP for neighbor discovery. ---
# Do not flush IPv4: Docker and the existing reject-at-end policy already hold 22/80/443.
ensure_ip6_rule() {
  local spec="$1"
  if ip6tables -C INPUT ${spec} 2>/dev/null; then
    return 0
  fi
  ip6tables -A INPUT ${spec}
}
ensure_ip6_rule "-m state --state RELATED,ESTABLISHED -j ACCEPT"
ensure_ip6_rule "-p tcp --dport 22 -j ACCEPT"
ensure_ip6_rule "-p tcp --dport 80 -j ACCEPT"
ensure_ip6_rule "-p tcp --dport 443 -j ACCEPT"
ensure_ip6_rule "-p ipv6-icmp -j ACCEPT"
ensure_ip6_rule "-i lo -j ACCEPT"
if ! ip6tables -C INPUT -j REJECT --reject-with icmp6-adm-prohibited 2>/dev/null; then
  ip6tables -A INPUT -j REJECT --reject-with icmp6-adm-prohibited
fi
ip6tables -P FORWARD DROP
netfilter-persistent save

# --- Unattended security updates, no automatic reboot (CHOICE) ---
apt-get install -y unattended-upgrades
if [[ ! -f /etc/apt/apt.conf.d/20auto-upgrades ]]; then
  cat >/etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
fi
install -m 0644 "${HOST_DIR}/52h4ck-unattended" /etc/apt/apt.conf.d/52h4ck-unattended
systemctl enable --now unattended-upgrades
systemctl enable --now apt-daily.timer apt-daily-upgrade.timer

# --- Docker default log rotation (applies to containers created after a daemon restart) ---
if [[ -f /etc/docker/daemon.json ]]; then
  cp -a /etc/docker/daemon.json "${BACKUP_ROOT}/daemon.json"
fi
install -m 0644 "${HOST_DIR}/docker-daemon.json" /etc/docker/daemon.json
echo "Wrote /etc/docker/daemon.json. Not restarting Docker now (game stays up). Compose logging covers current stack after recreate."

# --- Cron: backup + monitor. Offsite copy is not scheduled. ---
install -m 0644 "${HOST_DIR}/h4ck.cron" /etc/cron.d/h4ck
chmod 644 /etc/cron.d/h4ck

echo "Host hardening applied. Verify a NEW ssh session before closing the old one."
echo "fail2ban: sudo fail2ban-client status sshd"
echo "monitor: /opt/h4ck/deploy/scripts/monitor.sh"
echo "backup:  /opt/h4ck/deploy/scripts/backup-db.sh"
