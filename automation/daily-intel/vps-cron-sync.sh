#!/usr/bin/env bash
# ZRC Browser — 1-Command VPS Daily Intelligence Sync
# Crontab example (daily 00:05 UTC):
#   5 0 * * * /opt/zrcweb/automation/daily-intel/vps-cron-sync.sh >> /var/log/zrc-daily-intel.log 2>&1

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FEED_DIR="${ZRC_PUBLIC_FEED_DIR:-/var/www/coremail.shop/releases}"
OUT_FILE="${FEED_DIR}/daily-intel.json"

mkdir -p "${FEED_DIR}"

echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Generating ZRC Browser daily-intel.json -> ${OUT_FILE}"
node "${SCRIPT_DIR}/generate-daily-intel.mjs" --out="${OUT_FILE}"

chmod 644 "${OUT_FILE}"
echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Published cleanly to ${OUT_FILE}"
