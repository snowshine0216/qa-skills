#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_PATH="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/run.sh"
LABEL_DEFAULT="com.qa-skills.fix-tracker"

# PURE — render a LaunchAgent plist (no cluster, no I/O)
cmd_launchd_plist() {
  local interval=900 script="$SCRIPT_PATH" log="$HOME/Library/Logs/fix-tracker.log" label="$LABEL_DEFAULT"
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --interval) interval="$2"; shift 2 ;;
      --script)   script="$2";   shift 2 ;;
      --log)      log="$2";      shift 2 ;;
      --label)    label="$2";    shift 2 ;;
      *) echo "launchd-plist: unknown arg: $1" >&2; return 1 ;;
    esac
  done
  cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${label}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${script}</string>
    <string>sweep</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
  </dict>
  <key>StartInterval</key>
  <integer>${interval}</integer>
  <key>RunAtLoad</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${log}</string>
  <key>StandardErrorPath</key>
  <string>${log}</string>
</dict>
</plist>
EOF
}

# I/O — install / uninstall (mutates ~/Library/LaunchAgents)
# F1: run.sh cannot be copied in isolation — it launches
# `node <its-dir>/cli.mjs`, and cli.mjs imports the repo-level
# `../../../lib/env.mjs` plus needs the sibling lib/, server.mjs, config/,
# static/. Copying only run.sh into an install dir breaks the module lookup;
# copying the whole skill breaks the `../../../lib/env.mjs` relative import
# (it would resolve outside the copy). So the LaunchAgent runs the in-repo
# script path directly — no copy step at all.
cmd_install_cron() {
  local minutes="${FIX_TRACKER_SWEEP_MINUTES:-15}"
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --minutes) minutes="$2"; shift 2 ;;
      *) echo "install-cron: unknown arg: $1" >&2; return 1 ;;
    esac
  done
  local interval=$(( minutes * 60 ))
  local agent_dir="$HOME/Library/LaunchAgents"
  local plist_path="$agent_dir/${LABEL_DEFAULT}.plist"
  local log_path="$HOME/Library/Logs/fix-tracker.log"
  mkdir -p "$agent_dir" "$(dirname "$log_path")"
  cmd_launchd_plist --interval "$interval" --script "$SCRIPT_PATH" --log "$log_path" --label "$LABEL_DEFAULT" > "$plist_path"
  launchctl unload "$plist_path" 2>/dev/null || true
  if launchctl load "$plist_path" 2>/dev/null; then
    echo "Installed and loaded LaunchAgent: $plist_path"
    echo "  runs '$SCRIPT_PATH sweep' every ${interval}s; logs -> $log_path"
    echo "  uninstall: bash $0 uninstall-cron"
  else
    echo "Wrote $plist_path but 'launchctl load' failed — load it manually:" >&2
    echo "  launchctl load $plist_path" >&2
    return 1
  fi
}

cmd_uninstall_cron() {
  local plist_path="$HOME/Library/LaunchAgents/${LABEL_DEFAULT}.plist"
  launchctl unload "$plist_path" 2>/dev/null || true
  rm -f "$plist_path"
  echo "Removed LaunchAgent: $plist_path"
}

case "${1:-}" in
  launchd-plist)  shift; cmd_launchd_plist "$@" ;;
  install-cron)   shift; cmd_install_cron "$@" ;;
  uninstall-cron) cmd_uninstall_cron ;;
  *) echo "Usage: fixtracker-cron.sh {launchd-plist|install-cron|uninstall-cron}" >&2; exit 1 ;;
esac
