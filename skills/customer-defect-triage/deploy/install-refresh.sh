#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SERVE_LABEL="com.qa-skills.customer-defect-triage"
REFRESH_LABEL="com.qa-skills.customer-defect-triage.refresh"
INSTALL_DIR="${HOME}/Library/Application Support/com.qa-skills.customer-defect-triage.refresh"
SERVE_PLIST="${HOME}/Library/LaunchAgents/com.qa-skills.customer-defect-triage.plist"
REFRESH_PLIST="${HOME}/Library/LaunchAgents/com.qa-skills.customer-defect-triage.refresh.plist"
DOMAIN="gui/$(id -u)"
REPO="${QA_SKILLS_HOME:-/Users/xuyin/Documents/Repository/qa-skills}"
LSOF_BIN="${CDT_LSOF_BIN:-/usr/sbin/lsof}"
KILL_BIN="${CDT_KILL_BIN:-/bin/kill}"
HOURS="${REPO}/output/customer-defect-triage/runtime/hours"
POINTER="${INSTALL_DIR}/last-projection.path"

validate_code_root() (
  local code_root git_root head git_variable
  # Bash 3.2 prefix expansion; isolate every Git namespace only for these probes.
  for git_variable in ${!GIT_@}; do
    unset "$git_variable"
  done
  code_root="$(cd "${QA_SKILLS_CODE_ROOT:-$REPO}" 2>/dev/null && pwd -P)" || return 1
  [[ "$(git -C "$code_root" rev-parse --is-inside-work-tree 2>/dev/null)" == true ]] || return 1
  git_root="$(git -C "$code_root" rev-parse --show-toplevel 2>/dev/null)" || return 1
  git_root="$(cd "$git_root" 2>/dev/null && pwd -P)" || return 1
  [[ "$code_root" == "$git_root" ]] || return 1
  head="$(git -C "$code_root" rev-parse HEAD 2>/dev/null)" || return 1
  [[ "$head" =~ ^[0-9a-fA-F]{40}$ ]]
)

if ! validate_code_root; then
  echo "install-refresh: require a Git-backed checkout root with a valid 40-hex HEAD: ${QA_SKILLS_CODE_ROOT:-$REPO}" >&2
  echo "Set QA_SKILLS_CODE_ROOT (or QA_SKILLS_HOME) to a real Git checkout at the reviewed revision; source archives and nested repository directories are unsupported. No service changes made." >&2
  exit 1
fi

mkdir -p "$INSTALL_DIR" "$(dirname "$SERVE_PLIST")"
cp "${SCRIPT_DIR}/refresh-and-serve.sh" "${INSTALL_DIR}/refresh-and-serve.sh"
cp "${SCRIPT_DIR}/serve-live.sh" "${INSTALL_DIR}/serve-live.sh"
chmod +x "${INSTALL_DIR}/refresh-and-serve.sh" "${INSTALL_DIR}/serve-live.sh"

pointer_ok() {
  [[ -f "$POINTER" ]] || return 1
  existing="$(tr -d '\n' < "$POINTER")"
  [[ -n "$existing" && -f "$existing" ]] || return 1
  case "$existing" in
    *..*) return 1 ;;
  esac
  [[ "$existing" == "${HOURS}/"* && "$existing" == */projection.json ]]
}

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

if ! pointer_ok; then
  newest="$(ls -1dt "${HOURS}/run-"*/projection.json 2>/dev/null | head -n 1 || true)"
  if [[ -z "$newest" || ! -f "$newest" ]]; then
    echo "install-refresh: no hour projection.json under runtime/hours; refuse to bootstrap a crash loop" >&2
    exit 1
  fi
  tmp="${POINTER}.tmp.$$"
  printf '%s\n' "$newest" > "$tmp"
  mv "$tmp" "$POINTER"
fi

cp "${SCRIPT_DIR}/${SERVE_LABEL}.plist" "$SERVE_PLIST"
cp "${SCRIPT_DIR}/${REFRESH_LABEL}.plist" "$REFRESH_PLIST"
for plist in "$SERVE_PLIST" "$REFRESH_PLIST"; do
  plutil -replace EnvironmentVariables.QA_SKILLS_HOME -string "$REPO" "$plist"
  if [[ -n "${QA_SKILLS_CODE_ROOT:-}" ]]; then
    plutil -insert EnvironmentVariables.QA_SKILLS_CODE_ROOT -string "$QA_SKILLS_CODE_ROOT" "$plist"
  fi
done

launchctl bootout "${DOMAIN}/${SERVE_LABEL}" 2>/dev/null || true
launchctl bootout "${DOMAIN}/${REFRESH_LABEL}" 2>/dev/null || true

OLD_PIDS="$(listen_pids)"
if [[ -n "$OLD_PIDS" ]]; then
  # shellcheck disable=SC2086
  "$KILL_BIN" $OLD_PIDS 2>/dev/null || true
  waited=0
  while old_still_listening "$OLD_PIDS" "$(listen_pids)" && [[ "$waited" -lt 15 ]]; do
    sleep 1
    waited=$((waited + 1))
  done
  if old_still_listening "$OLD_PIDS" "$(listen_pids)"; then
    echo "install-refresh: :4319 still listening after kill" >&2
    exit 1
  fi
fi

launchctl bootstrap "${DOMAIN}" "$SERVE_PLIST"
launchctl bootstrap "${DOMAIN}" "$REFRESH_PLIST"
OLD_PIDS="$(listen_pids)"
launchctl kickstart -k "gui/$(id -u)/com.qa-skills.customer-defect-triage"

waited=0
while [[ "$waited" -lt 45 ]]; do
  now="$(listen_pids)"
  if [[ -n "$now" ]] && ! old_still_listening "$OLD_PIDS" "$now"; then
    exit 0
  fi
  sleep 1
  waited=$((waited + 1))
done
echo "install-refresh: :4319 never started listening" >&2
exit 1
