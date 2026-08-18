#!/usr/bin/env bash
set -euo pipefail

RUN_KEY="${1:-}"
RUN_DIR="${2:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CODE_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
# shellcheck source=/dev/null
source "${CODE_ROOT}/lib/run-trace/mainRoot.sh"
REPO_ROOT="${REPO_ROOT:-${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "${SCRIPT_DIR}")}}"

[[ -n "$RUN_KEY" && -n "$RUN_DIR" ]] || { echo "Usage: phase3.sh <run_key> <run_dir>" >&2; exit 1; }
[[ -f "$RUN_DIR/task.json" ]] || { echo "Missing task.json" >&2; exit 1; }

TS="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
REPORT_FILE="${RUN_DIR}/${RUN_KEY}_AGGREGATE_REPORT.md"

if [[ -z "${FEISHU_CHAT_ID:-}" ]]; then
  echo "PHASE3_NOTIFICATION_SKIPPED: FEISHU_CHAT_ID not set"
  jq --arg ts "$TS" \
    '.notification_status = "skipped" | .overall_status = "completed" | .current_phase = "phase3_done" | .updated_at = $ts' \
    "$RUN_DIR/task.json" > "$RUN_DIR/task.json.tmp" && mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"
  exit 0
fi

# Build summary text
SUMMARY_TEXT="$(node "$SCRIPT_DIR/lib/build_feishu_summary.mjs" "$RUN_DIR" --text 2>/dev/null)" || {
  echo "WARN: Failed to build Feishu summary text, using fallback" >&2
  total="$(jq '.total_defects // 0' "$RUN_DIR/task.json")"
  SUMMARY_TEXT="Ready Defect Analysis complete [${RUN_KEY}]
Defects: ${total} analyzed
Report: ${REPORT_FILE}"
}

# Send plain text notification
node "$CODE_ROOT/bin/feishu-send" "$FEISHU_CHAT_ID" "$SUMMARY_TEXT" 2>/dev/null && {
  echo "FEISHU_TEXT_SENT"
} || {
  echo "WARN: Feishu text notification failed (non-fatal)" >&2
}

# Send interactive card if credentials available
if [[ -n "${FEISHU_APP_ID:-}" && -n "${FEISHU_APP_SECRET:-}" ]]; then
  node "$SCRIPT_DIR/lib/send_feishu_card.mjs" "$RUN_DIR" "$FEISHU_CHAT_ID" 2>/dev/null && {
    echo "FEISHU_CARD_SENT"
  } || {
    echo "WARN: Feishu card notification failed (non-fatal)" >&2
  }
fi

jq --arg ts "$TS" \
  '.notification_status = "sent" | .overall_status = "completed" | .current_phase = "phase3_done" | .updated_at = $ts' \
  "$RUN_DIR/task.json" > "$RUN_DIR/task.json.tmp" && mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"

jq --arg ts "$TS" '.notification_sent_at = $ts | .updated_at = $ts' \
  "$RUN_DIR/run.json" > "$RUN_DIR/run.json.tmp" && mv "$RUN_DIR/run.json.tmp" "$RUN_DIR/run.json"

echo "PHASE3_DONE"
