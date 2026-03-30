#!/usr/bin/env bash
set -euo pipefail

RUN_KEY="${1:-}"
RUN_DIR="${2:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONTEXT_DIR="$RUN_DIR/context"

[[ -n "$RUN_KEY" && -n "$RUN_DIR" ]] || { echo "Usage: phase0.sh <run_key> <run_dir>" >&2; exit 1; }
mkdir -p "$CONTEXT_DIR/spawn_results" "$RUN_DIR/archive"

STATE="$("$SCRIPT_DIR/check_resume.sh" "$RUN_KEY" "$RUN_DIR" | awk -F= '/^REPORT_STATE=/{print $2; exit}')"
SELECTED_MODE="${SELECTED_MODE:-}"

select_mode() {
  local state="$1"
  case "$state" in
    REPORT_EXISTS)   echo "${SELECTED_MODE:-check_new}" ;;
    PLANS_COMPLETE)  echo "${SELECTED_MODE:-generate_from_cache}" ;;
    PLANS_PARTIAL)   echo "${SELECTED_MODE:-resume}" ;;
    CONTEXT_ONLY)    echo "${SELECTED_MODE:-resume}" ;;
    *)               echo "${SELECTED_MODE:-proceed}" ;;
  esac
}

MODE="$(select_mode "$STATE")"

if [[ "$MODE" == "use_existing" && "$STATE" == "REPORT_EXISTS" ]]; then
  echo "PHASE0_USE_EXISTING"
  exit 0
fi

if [[ "$MODE" == "full_regenerate" ]]; then
  TS_ARCH="$(date +%Y%m%d-%H%M%S)"
  mkdir -p "$RUN_DIR/archive/$TS_ARCH"
  find "$RUN_DIR" -maxdepth 1 -type f | while read -r f; do
    mv "$f" "$RUN_DIR/archive/$TS_ARCH/"
  done
  [[ -d "$CONTEXT_DIR" ]] && mv "$CONTEXT_DIR" "$RUN_DIR/archive/$TS_ARCH/context" || true
  mkdir -p "$CONTEXT_DIR/spawn_results"
  STATE="FRESH"
  MODE="proceed"
fi

# Validate required env vars
for var in JIRA_BASE_URL JIRA_EMAIL JIRA_API_TOKEN; do
  [[ -n "${!var:-}" ]] || { echo "Missing required env var: $var" >&2; exit 1; }
done

# Warn if notification vars missing (non-fatal)
if [[ -z "${FEISHU_CHAT_ID:-}" ]]; then
  echo "WARN: FEISHU_CHAT_ID not set — notification will be skipped" >&2
fi

TS="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
JQL="${JIRA_READY_DEFECTS_JQL:-type = Defect AND (assignee = currentUser() OR reporter = currentUser()) AND status != Done AND \"Ready State\" = Yes ORDER BY updatedDate ASC}"
READY_STATE_FIELD="${JIRA_READY_STATE_FIELD:-Ready State}"
READY_STATE_VALUE="${JIRA_READY_STATE_VALUE:-Yes}"

# Write or update task.json
if [[ -f "$RUN_DIR/task.json" ]] && [[ "$MODE" != "proceed" ]]; then
  # Preserve existing defect state on resume
  jq --arg phase "phase0_prepare" --arg ts "$TS" \
    '.overall_status = "in_progress" | .current_phase = $phase | .updated_at = $ts' \
    "$RUN_DIR/task.json" > "$RUN_DIR/task.json.tmp" && mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"
else
  jq -n \
    --arg run_key "$RUN_KEY" \
    --arg jql "$JQL" \
    --arg ready_state_field "$READY_STATE_FIELD" \
    --arg ready_state_value "$READY_STATE_VALUE" \
    --arg ts "$TS" \
    '{
      run_key: $run_key,
      overall_status: "in_progress",
      current_phase: "phase0_prepare",
      jql: $jql,
      ready_state_field: $ready_state_field,
      ready_state_value: $ready_state_value,
      total_defects: 0,
      pending_defects: 0,
      completed_defects: 0,
      failed_defects: [],
      defects: {},
      notification_status: "pending",
      data_fetched_at: null,
      report_generated_at: null,
      updated_at: $ts
    }' > "$RUN_DIR/task.json"
fi

jq -n --arg ts "$TS" \
  '{
    data_fetched_at: null,
    spawn_history: {},
    report_generated_at: null,
    notification_sent_at: null,
    updated_at: $ts
  }' > "$RUN_DIR/run.json"

echo "PHASE0_DONE: mode=$MODE state=$STATE"
