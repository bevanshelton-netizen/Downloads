#!/usr/bin/env bash
# IZAKHONO NODE01 candidate-host inspection (Linux)
# READ-ONLY inventory. No install, service changes, firewall/DNS changes, or NODE01 binding.
set -u
OUT="${1:-IZAKHONO-HOST-INSPECTION-$(date -u +%Y%m%d-%H%M%S).txt}"
{
  echo "IZAKHONO NODE01 owned-host read-only inspection v1"
  echo "UTC: $(date -u +%FT%TZ)"
  echo "CHANGES_MADE=false"
  echo "NODE01_BINDING=UNBOUND"
  echo "PRODUCTION_APPROVAL=NOT_GRANTED"
  echo
  echo "=== HOST ==="
  hostnamectl 2>/dev/null || hostname
  echo
  echo "=== OS ==="
  cat /etc/os-release 2>/dev/null || true
  uname -a
  echo
  echo "=== CPU ==="
  lscpu 2>/dev/null || grep -m 8 -E 'model name|processor|CPU cores' /proc/cpuinfo
  echo
  echo "=== MEMORY ==="
  free -h 2>/dev/null || cat /proc/meminfo
  echo
  echo "=== STORAGE DEVICES ==="
  lsblk -o NAME,TYPE,SIZE,ROTA,MODEL,FSTYPE,MOUNTPOINTS 2>/dev/null || true
  echo
  echo "=== FILESYSTEM CAPACITY ==="
  df -hT 2>/dev/null || true
  echo
  echo "=== BLOCK DEVICE HEALTH (if smartctl already exists; no tests started) ==="
  if command -v smartctl >/dev/null 2>&1; then
    for d in /dev/sd? /dev/nvme?n1; do
      [ -b "$d" ] || continue
      echo "--- $d ---"
      sudo -n smartctl -H "$d" 2>/dev/null || echo "Health query unavailable without existing permission."
    done
  else
    echo "smartctl not installed; no package installation attempted."
  fi
  echo
  echo "=== NETWORK ADAPTERS (addresses intentionally excluded) ==="
  ip -brief link 2>/dev/null || true
  echo
  echo "=== VIRTUALIZATION ==="
  systemd-detect-virt 2>/dev/null || true
  echo
  echo "=== SECURITY POSTURE INDICATORS ==="
  command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null || true
  command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state 2>/dev/null || true
  command -v getenforce >/dev/null 2>&1 && getenforce 2>/dev/null || true
  command -v aa-status >/dev/null 2>&1 && aa-status --enabled 2>/dev/null || true
  echo
  echo "=== RUNNING SERVICES (sample) ==="
  systemctl --type=service --state=running --no-pager 2>/dev/null | head -n 35 || true
  echo
  echo "=== CONTAINER RUNTIME (read-only version query) ==="
  command -v docker >/dev/null 2>&1 && docker version --format '{{.Server.Version}}' 2>/dev/null || echo "Docker server unavailable."
  echo
  echo "=== POWER / THERMAL ==="
  command -v upower >/dev/null 2>&1 && upower -e 2>/dev/null | head -n 20 || true
  echo
  echo "=== MANUAL REVIEW REQUIRED ==="
  echo "Confirm ownership, physical condition, UPS, backup/restore, workload capacity, access controls and disk health."
  echo "This report is not production acceptance. NODE01 remains UNBOUND."
} > "$OUT"
echo "Read-only inspection complete. Report: $OUT"
echo "No configuration changes were made. NODE01 remains UNBOUND."
