#!/usr/bin/env bash
# eks-operator-watch.sh — proactive health probe for the CLUSTER-WIDE mstr-operator.
#
# Catches the boot-time informer race that silently kills event-driven reconcile
# while the timer monitor keeps envs looking RUNNING (envs stall for hours on a
# pending build/generation bump with no visible error). See:
#   references/debug.md#operator-stuck-in-unrecoverable-cache
#   memory: reference_eks_operator_boot_informer_race_silent_upgrade_stall
#
# Two independent detectors:
#   A. log classifier  — the most-recent boot marker in each operator pod must be
#      "all event sources are healthy", not an "Informer not ready ... giving up".
#   B. reconcile liveness (log-independent) — across all MstrEnvironments, the
#      newest operator status-write (managedFields) must be NEWER than the newest
#      operator pod startTime, i.e. the running operator has reconciled since boot.
#      (observedGeneration/lastReconcileTime are empty on every env on this
#      operator build, so they are NOT used.)
#
# Read-only against the cluster. Exit 0 = HEALTHY, 1 = WEDGED/RED, 2 = could not probe.
#
# Subcommands (pure, cluster-free — used by tests and for composition):
#   classify              read operator log text on stdin -> verdict token + exit code
#   launchd-plist         print a LaunchAgent plist to stdout
#   install-cron          write the plist to ~/Library/LaunchAgents and load it
#   uninstall-cron        unload and remove the plist
#
# Options (live probe, the default):
#   --quiet               print only when the verdict is RED (cron-friendly)
#   --notify              on RED, fire a macOS notification (+ Teams if
#                         TEAMS_WEBHOOK_URL is set)
#   --watch [N]           re-run every N seconds (default 300) in the foreground
#
# Env overrides:
#   ADMIN_KUBECONFIG   default $HOME/.kube/config
#   ADMIN_CONTEXT      default sa-context-Cluster-CTC
#   OPERATOR_NS        default mstr-operator
#   OPERATOR_LABEL     default app.kubernetes.io/name=mstr-operator
#   OPERATOR_DEPLOY    default mstr-operator-deployment
#   STALE_GRACE_SECS   default 360   (skip detector B until the pod is older than this)
#   TEAMS_WEBHOOK_URL  optional      (POST a card on RED when --notify is set)
set -uo pipefail

ADMIN_KUBECONFIG="${ADMIN_KUBECONFIG:-$HOME/.kube/config}"
ADMIN_CONTEXT="${ADMIN_CONTEXT:-sa-context-Cluster-CTC}"
OPERATOR_NS="${OPERATOR_NS:-mstr-operator}"
OPERATOR_LABEL="${OPERATOR_LABEL:-app.kubernetes.io/name=mstr-operator}"
OPERATOR_DEPLOY="${OPERATOR_DEPLOY:-mstr-operator-deployment}"
STALE_GRACE_SECS="${STALE_GRACE_SECS:-360}"
LABEL_DEFAULT="com.mstr.eks-operator-watch"

SCRIPT_PATH="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$(basename "${BASH_SOURCE[0]}")"

# --- terminal colors --------------------------------------------------------
if [[ -t 1 ]]; then
  C_RED='\033[31m'; C_GREEN='\033[32m'; C_YELLOW='\033[33m'
  C_BOLD='\033[1m'; C_DIM='\033[2m'; C_RESET='\033[0m'
else
  C_RED=; C_GREEN=; C_YELLOW=; C_BOLD=; C_DIM=; C_RESET=
fi
ok()   { printf "  ${C_GREEN}OK${C_RESET}    %s\n" "$1"; }
warn() { printf "  ${C_YELLOW}WARN${C_RESET}  %s\n" "$1"; }
fail() { printf "  ${C_RED}FAIL${C_RESET}  %s\n" "$1"; }
info() { printf "  ${C_DIM}info${C_RESET}  %s\n" "$1"; }
hdr()  { printf "\n${C_BOLD}%s${C_RESET}\n" "$1"; }

# ============================================================================
# PURE UNIT 1 — classify operator boot logs (no cluster, no I/O)
# Most-recent boot marker wins, so a re-restart that recovered reads HEALTHY.
# ============================================================================
classify_logs() {
  awk '
    /all event sources are healthy/ { healthy = NR }
    /Informer not ready after/ || /informer manually stopped before starting/ || /namespace initialization attempt [0-9]+ of 30 failed/ { giveup = NR }
    END {
      if (healthy == 0 && giveup == 0) { print "NO_BOOT_MARKER"; exit 0 }
      if (healthy > giveup)            { print "HEALTHY"; exit 0 }
      print "WEDGED_INFORMER_RACE"; exit 0
    }
  '
}

cmd_classify() {
  local token
  token="$(classify_logs)"
  printf '%s\n' "$token"
  case "$token" in
    HEALTHY)              return 0 ;;
    WEDGED_INFORMER_RACE) return 1 ;;
    *)                    return 2 ;;  # NO_BOOT_MARKER / indeterminate
  esac
}

# ============================================================================
# PURE UNIT 2 — render a LaunchAgent plist (no cluster, no I/O)
# ============================================================================
cmd_launchd_plist() {
  local interval=3600 script="$SCRIPT_PATH" log="$HOME/Library/Logs/eks-operator-watch.log" label="$LABEL_DEFAULT"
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
    <string>--quiet</string>
    <string>--notify</string>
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

# --- launchd install / uninstall (mutates ~/Library/LaunchAgents) ------------
cmd_install_cron() {
  local interval=3600
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --interval) interval="$2"; shift 2 ;;
      *) echo "install-cron: unknown arg: $1" >&2; return 1 ;;
    esac
  done
  local agent_dir="$HOME/Library/LaunchAgents"
  local plist_path="$agent_dir/${LABEL_DEFAULT}.plist"
  local log_path="$HOME/Library/Logs/eks-operator-watch.log"
  # Run the agent from a copy OUTSIDE the TCC-protected folders (~/Documents,
  # ~/Desktop, ~/Downloads): a LaunchAgent executes via /bin/bash, which lacks
  # Full Disk Access and gets "Operation not permitted" running a script under
  # them. ~/Library/Application Support is not TCC-gated. Re-run install-cron
  # to refresh this copy after updating the repo script.
  local install_dir="$HOME/Library/Application Support/${LABEL_DEFAULT}"
  local installed_script="$install_dir/eks-operator-watch.sh"
  mkdir -p "$agent_dir" "$install_dir" "$(dirname "$log_path")"
  cp "$SCRIPT_PATH" "$installed_script"
  chmod +x "$installed_script"
  cmd_launchd_plist --interval "$interval" --script "$installed_script" --log "$log_path" --label "$LABEL_DEFAULT" > "$plist_path"
  launchctl unload "$plist_path" 2>/dev/null || true
  if launchctl load "$plist_path" 2>/dev/null; then
    echo "Installed and loaded LaunchAgent: $plist_path"
    echo "  script copy: $installed_script  (TCC-safe; refresh by re-running install-cron)"
    echo "  runs every ${interval}s; logs -> $log_path"
    echo "  uninstall: bash $SCRIPT_PATH uninstall-cron"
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
  rm -rf "$HOME/Library/Application Support/${LABEL_DEFAULT}"
  echo "Removed LaunchAgent: $plist_path"
}

# ============================================================================
# I/O LAYER — live probe against the cluster
# ============================================================================
kc() { kubectl --kubeconfig "$ADMIN_KUBECONFIG" --context "$ADMIN_CONTEXT" "$@"; }

iso_to_epoch() {
  local t="$1"
  date -u -j -f "%Y-%m-%dT%H:%M:%SZ" "$t" "+%s" 2>/dev/null \
    || date -u -d "$t" "+%s" 2>/dev/null \
    || echo 0
}

notify_red() {
  local title="$1" msg="$2"
  if command -v osascript >/dev/null 2>&1; then
    osascript -e "display notification \"${msg//\"/\\\"}\" with title \"${title//\"/\\\"}\" sound name \"Basso\"" >/dev/null 2>&1 || true
  fi
  if [[ -n "${TEAMS_WEBHOOK_URL:-}" ]]; then
    curl -fsS -H 'Content-Type: application/json' \
      -d "{\"@type\":\"MessageCard\",\"@context\":\"http://schema.org/extensions\",\"themeColor\":\"d63333\",\"title\":\"${title}\",\"text\":\"${msg}\"}" \
      "$TEAMS_WEBHOOK_URL" >/dev/null 2>&1 || true
  fi
}

run_probe() {
  local quiet="$1" do_notify="$2"
  local out="" red=0 summary=""

  # buffer report so --quiet can suppress it when green
  emit() { out+="$(printf "%b" "$1")"$'\n'; }

  local pods_json
  pods_json="$(kc -n "$OPERATOR_NS" get pods -l "$OPERATOR_LABEL" -o json 2>/dev/null)" || {
    echo "Error: cannot reach operator via context '$ADMIN_CONTEXT' (kubeconfig $ADMIN_KUBECONFIG)" >&2
    return 2
  }
  local npods
  npods="$(printf '%s' "$pods_json" | jq '.items | length')"
  if [[ "${npods:-0}" -eq 0 ]]; then
    echo "Error: no operator pods match label '$OPERATOR_LABEL' in ns '$OPERATOR_NS'" >&2
    return 2
  fi

  local now_epoch newest_pod_start=0
  now_epoch="$(date -u +%s)"

  emit "${C_BOLD}mstr-operator boot health (per pod)${C_RESET}"
  local i name start restarts phase logs token start_epoch age
  for i in $(seq 0 $((npods-1))); do
    name="$(printf '%s' "$pods_json"     | jq -r ".items[$i].metadata.name")"
    start="$(printf '%s' "$pods_json"    | jq -r ".items[$i].status.startTime // \"\"")"
    restarts="$(printf '%s' "$pods_json" | jq -r "[.items[$i].status.containerStatuses[]?.restartCount] | add // 0")"
    phase="$(printf '%s' "$pods_json"    | jq -r ".items[$i].status.phase")"
    start_epoch="$(iso_to_epoch "$start")"
    [[ "$start_epoch" -gt "$newest_pod_start" ]] && newest_pod_start="$start_epoch"
    age=$(( now_epoch - start_epoch ))

    logs="$(kc -n "$OPERATOR_NS" logs "$name" --tail=-1 2>/dev/null)"
    token="$(printf '%s\n' "$logs" | classify_logs)"

    case "$token" in
      HEALTHY)
        emit "  ${C_GREEN}OK${C_RESET}    $name  phase=$phase restarts=$restarts age=$((age/60))m — last boot: all event sources healthy" ;;
      WEDGED_INFORMER_RACE)
        emit "  ${C_RED}FAIL${C_RESET}  $name  phase=$phase restarts=$restarts age=$((age/60))m — boot informer race: event-driven reconcile is DEAD"
        red=1 ;;
      *)
        emit "  ${C_YELLOW}WARN${C_RESET}  $name  phase=$phase restarts=$restarts age=$((age/60))m — no boot marker in retained logs (rotated); rely on liveness below" ;;
    esac
  done

  # --- Detector B: reconcile liveness across all envs -----------------------
  emit ""
  emit "${C_BOLD}Reconcile liveness (status-writes vs operator boot)${C_RESET}"
  local crs_json
  crs_json="$(kc get mstrenvironment -A --show-managed-fields -o json 2>/dev/null)" || crs_json='{"items":[]}'
  # newest operator status-write epoch + count of envs reconciled since boot
  local liveness
  liveness="$(printf '%s' "$crs_json" | jq -r --argjson boot "$newest_pod_start" '
    def to_epoch: (sub("Z$";"Z") | strptime("%Y-%m-%dT%H:%M:%SZ") | mktime);
    [ .items[]
      | [ .metadata.managedFields[]?
          | select(.subresource=="status")
          | select(.manager|test("fabric8|operator";"i"))
          | .time ] | sort | last // empty
      | to_epoch ] as $writes
    | { total: (.items|length),
        newest: ($writes | max // 0),
        fresh:  ([ $writes[] | select(. > $boot) ] | length) }
    | "\(.total) \(.newest) \(.fresh)"' 2>/dev/null)"
  local total newest fresh
  read -r total newest fresh <<<"${liveness:-0 0 0}"
  local pod_age=$(( now_epoch - newest_pod_start ))

  if [[ "$pod_age" -le "$STALE_GRACE_SECS" ]]; then
    emit "  ${C_DIM}info${C_RESET}  operator only $((pod_age/60))m old (< grace ${STALE_GRACE_SECS}s) — first timer cycle not due; liveness inconclusive"
  elif [[ "${newest:-0}" -gt "$newest_pod_start" ]]; then
    emit "  ${C_GREEN}OK${C_RESET}    $fresh/$total envs got an operator status-write since boot (newest $(( (now_epoch-newest)/60 ))m ago)"
  else
    emit "  ${C_RED}FAIL${C_RESET}  operator up $((pod_age/60))m but 0/$total envs reconciled since boot — event loop is dead"
    red=1
  fi

  # --- verdict --------------------------------------------------------------
  emit ""
  emit "${C_BOLD}Verdict${C_RESET}"
  if [[ "$red" -eq 0 ]]; then
    emit "  ${C_GREEN}${C_BOLD}HEALTHY${C_RESET}  operator is reconciling events"
    summary="HEALTHY"
  else
    emit "  ${C_RED}${C_BOLD}WEDGED${C_RESET}  operator is not reconciling new events — restart it:"
    emit "    kubectl --context $ADMIN_CONTEXT -n $OPERATOR_NS rollout restart deploy/$OPERATOR_DEPLOY"
    emit "  then re-run this probe; BOTH pods must log 'all event sources are healthy'."
    emit "  ${C_DIM}A bare restart can hit the same race — if still WEDGED, restart again.${C_RESET}"
    emit "  ${C_DIM}Expect an OOM (exit137) on the first new leader as the backlog drains; let the standby take over.${C_RESET}"
    emit "  ${C_DIM}Envs still showing a build/gen gap afterward: bump spec.internalRevision (STRING) to force reconcile.${C_RESET}"
    summary="WEDGED — restart deploy/$OPERATOR_DEPLOY"
  fi

  if [[ "$red" -eq 1 || "$quiet" -ne 1 ]]; then
    printf '%s' "$out"
  fi
  if [[ "$red" -eq 1 && "$do_notify" -eq 1 ]]; then
    notify_red "EKS cluster-a operator WEDGED" "$summary"
  fi
  return "$red"
}

# ============================================================================
# entrypoint
# ============================================================================
usage() {
  sed -n '2,40p' "$SCRIPT_PATH" | sed 's/^# \{0,1\}//'
  exit "${1:-0}"
}

main() {
  case "${1:-}" in
    classify)       cmd_classify ;;
    launchd-plist)  shift; cmd_launchd_plist "$@" ;;
    install-cron)   shift; cmd_install_cron "$@" ;;
    uninstall-cron) cmd_uninstall_cron ;;
    -h|--help)      usage 0 ;;
    ""|--quiet|--notify|--watch)
      local quiet=0 do_notify=0 interval=0 watch=0
      while [[ $# -gt 0 ]]; do
        case "$1" in
          --quiet)  quiet=1; shift ;;
          --notify) do_notify=1; shift ;;
          --watch)  watch=1; shift
                    if [[ "${1:-}" =~ ^[0-9]+$ ]]; then interval="$1"; shift; else interval=300; fi ;;
          *) echo "unknown option: $1" >&2; usage 1 ;;
        esac
      done
      if [[ "$watch" -eq 1 ]]; then
        while true; do
          run_probe "$quiet" "$do_notify" || true
          sleep "$interval"
        done
      else
        run_probe "$quiet" "$do_notify"
      fi
      ;;
    *) echo "unknown subcommand: $1" >&2; usage 1 ;;
  esac
}

main "$@"
