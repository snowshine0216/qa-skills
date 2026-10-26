#!/usr/bin/env bash
set -euo pipefail

REPO="${QA_SKILLS_HOME:-/Users/xuyin/Documents/Repository/qa-skills}"
OUTPUT="${REPO}/output/customer-defect-triage"
CODE_ROOT="${QA_SKILLS_CODE_ROOT:-$REPO}"
DEPLOY="${CODE_ROOT}/skills/customer-defect-triage/deploy"
LSOF_BIN="${CDT_LSOF_BIN:-/usr/sbin/lsof}"
LOG="${CDT_REFRESH_LOG:-/tmp/qa-skills-customer-defect-triage.refresh.log}"
ERR="${CDT_REFRESH_ERR:-/tmp/qa-skills-customer-defect-triage.refresh.err}"
SUPPORT="${HOME}/Library/Application Support/com.qa-skills.customer-defect-triage.refresh"
POINTER="${SUPPORT}/last-projection.path"

log() { echo "$*" | tee -a "$LOG"; }

cd "$REPO"
mkdir -p "${OUTPUT}/runtime"
LOCKDIR="${OUTPUT}/runtime/refresh.lockdir"
if ! mkdir "$LOCKDIR" 2>/dev/null; then
  holder=""
  if [[ -f "$LOCKDIR/pid" ]]; then
    holder="$(cat "$LOCKDIR/pid" 2>/dev/null || true)"
  fi
  if [[ -n "$holder" ]] && kill -0 "$holder" 2>/dev/null; then
    log "refresh-and-serve: previous run still holds the lock"
    exit 0
  fi
  log "refresh-and-serve: reclaiming stale lock"
  rm -f "$LOCKDIR/pid"
  rmdir "$LOCKDIR" 2>/dev/null || true
  if ! mkdir "$LOCKDIR" 2>/dev/null; then
    log "refresh-and-serve: previous run still holds the lock"
    exit 0
  fi
fi
echo "$$" > "$LOCKDIR/pid"
trap 'rm -f "$LOCKDIR/pid"; rmdir "$LOCKDIR" 2>/dev/null || true' EXIT
if ! command -v node >/dev/null 2>&1; then
  PINNED_NODE="/Users/xuyin/.nvm/versions/node/v25.8.1/bin/node"
  pinned_state="missing"
  if [[ -x "${PINNED_NODE}" ]]; then
    pinned_state="present but not on PATH"
  fi
  log "refresh-and-serve: node missing from PATH; pinned ${PINNED_NODE} is ${pinned_state}"
  echo "refresh-and-serve: node missing from PATH; pinned ${PINNED_NODE} is ${pinned_state}" >&2
  exit 1
fi

REFRESH_OUT="$(node "${DEPLOY}/refresh-hour.mjs" | tee -a "$LOG")"
PROJ="$(printf '%s\n' "$REFRESH_OUT" | node -e '
let text = ""
process.stdin.on("data", (chunk) => { text += chunk })
process.stdin.on("end", () => {
  const matches = [...text.matchAll(/"projectionPath"\s*:\s*"([^"]+)"/g)]
  process.stdout.write(matches.length ? matches[matches.length - 1][1] : "")
})
')"
if [[ -z "${PROJ}" || ! -f "${PROJ}" ]]; then
  log "refresh-and-serve: no hour projection found"
  echo "refresh-and-serve: no hour projection found" >&2
  exit 1
fi

mkdir -p "$SUPPORT"
tmp="${POINTER}.tmp.$$"
printf '%s\n' "$PROJ" > "$tmp"
mv "$tmp" "$POINTER"

listen_pids() {
  "$LSOF_BIN" -tiTCP:4319 -sTCP:LISTEN 2>/dev/null | tr '\n' ' ' | sed 's/ *$//' || true
}

old_still_listening() {
  local old="$1" now="$2" pid
  [[ -z "$old" ]] && return 1
  for pid in $old; do
    [[ " ${now} " == *" ${pid} "* ]] && return 0
  done
  return 1
}

wait_for_replaced_listener() {
  local old="$1" waited=0 now=""
  while [[ "$waited" -lt 45 ]]; do
    now="$(listen_pids)"
    if [[ -n "$now" ]] && ! old_still_listening "$old" "$now"; then
      log "refresh-and-serve: listening ${PROJ} pids ${now}"
      return 0
    fi
    sleep 1
    waited=$((waited + 1))
  done
  return 1
}

if launchctl print "gui/$(id -u)/com.qa-skills.customer-defect-triage" >/dev/null 2>&1; then
  OLD_PIDS="$(listen_pids)"
  launchctl kickstart -k "gui/$(id -u)/com.qa-skills.customer-defect-triage"
  if wait_for_replaced_listener "$OLD_PIDS"; then
    exit 0
  fi
  log "refresh-and-serve: :4319 never started listening"
  exit 1
fi

PIDS="$("$LSOF_BIN" -tiTCP:4319 -sTCP:LISTEN || true)"
if [[ -n "${PIDS}" ]]; then
  # shellcheck disable=SC2086
  kill ${PIDS} || true
  waited=0
  while [[ -n "$("$LSOF_BIN" -tiTCP:4319 -sTCP:LISTEN || true)" && "$waited" -lt 15 ]]; do
    sleep 1
    waited=$((waited + 1))
  done
  if [[ -n "$("$LSOF_BIN" -tiTCP:4319 -sTCP:LISTEN || true)" ]]; then
    log "refresh-and-serve: :4319 still listening after kill"
    exit 1
  fi
fi

nohup node "${DEPLOY}/serve-live.mjs" "${PROJ}" >>"$LOG" 2>>"$ERR" &
CHILD=$!
waited=0
while [[ "$waited" -lt 45 ]]; do
  if [[ -n "$("$LSOF_BIN" -tiTCP:4319 -sTCP:LISTEN || true)" ]] && kill -0 "$CHILD" 2>/dev/null; then
    log "refresh-and-serve: listening ${PROJ} pid ${CHILD}"
    exit 0
  fi
  if ! kill -0 "$CHILD" 2>/dev/null; then
    log "refresh-and-serve: serve-live exited before listen"
    exit 1
  fi
  sleep 1
  waited=$((waited + 1))
done
log "refresh-and-serve: :4319 never started listening"
exit 1
