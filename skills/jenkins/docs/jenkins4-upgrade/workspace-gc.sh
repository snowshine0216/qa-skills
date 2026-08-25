#!/bin/bash
# Daily Jenkins agent workspace GC. Runs from cron even when the controller
# has marked the node offline for disk, so the node can recover without a
# Jenkins executor.
#
# Deletes $AGENT_HOME/workspace entries not modified in KEEP_MINUTES.
# Under disk/inode pressure, KEEP_MINUTES drops so stale trees go first.
set -u
AGENT_HOME="${AGENT_HOME:-/home/admin/jenkins}"
WS="${AGENT_HOME}/workspace"
KEEP_MINUTES="${KEEP_MINUTES:-180}"
PRESSURE_KEEP_MINUTES="${PRESSURE_KEEP_MINUTES:-30}"
MIN_AVAIL_GB="${MIN_AVAIL_GB:-15}"
MAX_INODE_PCT="${MAX_INODE_PCT:-80}"
LOG="${AGENT_HOME}/workspace-gc.log"

mkdir -p "$(dirname "$LOG")"
exec >>"$LOG" 2>&1
echo "===== workspace-gc $(hostname) $(date -Iseconds) ====="
df -h /
df -i /

avail_gb=$(df -P / | awk 'NR==2 { printf "%d", $4/1024/1024 }')
inode_pct=$(df -i / | awk 'NR==2 { gsub(/%/,"",$5); print $5 }')
if [ "${avail_gb:-0}" -lt "$MIN_AVAIL_GB" ] || [ "${inode_pct:-0}" -ge "$MAX_INODE_PCT" ]; then
  KEEP_MINUTES="$PRESSURE_KEEP_MINUTES"
  echo "pressure avail_gb=${avail_gb} inode_pct=${inode_pct} -> KEEP_MINUTES=${KEEP_MINUTES}"
else
  echo "normal avail_gb=${avail_gb} inode_pct=${inode_pct} KEEP_MINUTES=${KEEP_MINUTES}"
fi

if [ ! -d "$WS" ]; then
  echo "no workspace dir $WS"
  exit 0
fi

find "$WS" -mindepth 1 -maxdepth 1 -mmin +"$KEEP_MINUTES" -print -exec rm -rf {} +

rm -rf /home/admin/.npm/_cacache /home/admin/.npm/_logs 2>/dev/null || true

nohup_out="${AGENT_HOME}/nohup.out"
if [ -f "$nohup_out" ]; then
  size=$(wc -c < "$nohup_out" | tr -d ' ')
  if [ "${size:-0}" -gt 10485760 ]; then
    : > "$nohup_out"
    echo "truncated nohup.out (was ${size} bytes)"
  fi
fi

echo "===== workspace-gc done $(date -Iseconds) ====="
df -h /
df -i /
