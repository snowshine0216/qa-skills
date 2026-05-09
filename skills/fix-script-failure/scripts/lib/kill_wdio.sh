#!/usr/bin/env bash
# kill_wdio.sh <tc_id>
#
# Stop the paused WDIO run for $tc_id and any chromedriver it spawned.
# Idempotent: exits 0 even if no process matches.
set -euo pipefail

TC_ID="${1:-}"
[[ -n "$TC_ID" ]] || { echo "Usage: kill_wdio.sh <tc_id>" >&2; exit 1; }
[[ "$TC_ID" =~ ^[A-Z0-9_-]+$ ]] || { echo "kill_wdio: invalid TC_ID: ${TC_ID}" >&2; exit 1; }

pkill -f "wdio.conf.ts.*--tcList=${TC_ID}" 2>/dev/null || true
# Brief wait for the WDIO process to release its chromedriver
sleep 1
pkill -f "chromedriver" 2>/dev/null || true
exit 0
