#!/usr/bin/env bash
# find_chrome_cdp.sh — discover the WDIO-launched Chrome's CDP URL.
#
# Scans `lsof -nP -iTCP -sTCP:LISTEN` for Google Chrome listeners, skips port
# 9224 (reserved local extension port), verifies each candidate via /json/version, and
# echoes the first valid CDP URL ("http://localhost:<port>") to stdout.
#
# Exit 0 on success (URL on stdout), 1 if no valid CDP found.
#
# For testability: if LSOF_OVERRIDE is set, its value is used as the lsof
# output instead of running `lsof`.
set -euo pipefail

if [[ -n "${LSOF_OVERRIDE:-}" ]]; then
  LSOF_OUT="$LSOF_OVERRIDE"
else
  LSOF_OUT="$(lsof -nP -iTCP -sTCP:LISTEN 2>/dev/null || true)"
fi

# Extract Google Chrome listening ports, skip 9224, in original order.
PORTS=()
while IFS= read -r line; do
  [[ "$line" == *Google* ]] || continue
  port="$(echo "$line" | grep -oE ':[0-9]+ \(LISTEN\)' | grep -oE '[0-9]+' | head -1)"
  [[ -n "$port" ]] || continue
  [[ "$port" == "9224" ]] && continue
  PORTS+=("$port")
done <<< "$LSOF_OUT"

for port in "${PORTS[@]}"; do
  if curl -sf --max-time 2 "http://localhost:$port/json/version" >/dev/null 2>&1; then
    echo "http://localhost:$port"
    exit 0
  fi
done

echo "find_chrome_cdp: no Chrome CDP endpoint found" >&2
exit 1
