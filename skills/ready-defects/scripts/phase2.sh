#!/usr/bin/env bash
set -euo pipefail

RUN_KEY="${1:-}"
RUN_DIR="${2:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CODE_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
# shellcheck source=/dev/null
source "${CODE_ROOT}/lib/run-trace/mainRoot.sh"
REPO_ROOT="${REPO_ROOT:-${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "${SCRIPT_DIR}")}}"

[[ -n "$RUN_KEY" && -n "$RUN_DIR" ]] || { echo "Usage: phase2.sh <run_key> <run_dir>" >&2; exit 1; }
[[ -f "$RUN_DIR/task.json" ]] || { echo "Missing task.json" >&2; exit 1; }

TS="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
REPORT_FILE="${RUN_DIR}/${RUN_KEY}_AGGREGATE_REPORT.md"

node "$SCRIPT_DIR/lib/build_aggregate_report.mjs" "$RUN_DIR" "$RUN_KEY" "$REPO_ROOT" \
  > "$REPORT_FILE" || { echo "Failed to build aggregate report" >&2; exit 1; }

jq --arg ts "$TS" --arg report "$REPORT_FILE" \
  '.overall_status = "report_ready"
  | .current_phase = "phase2_report"
  | .report_generated_at = $ts
  | .updated_at = $ts' \
  "$RUN_DIR/task.json" > "$RUN_DIR/task.json.tmp" && mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"

jq --arg ts "$TS" '.report_generated_at = $ts | .updated_at = $ts' \
  "$RUN_DIR/run.json" > "$RUN_DIR/run.json.tmp" && mv "$RUN_DIR/run.json.tmp" "$RUN_DIR/run.json"

echo "PHASE2_DONE: report=$REPORT_FILE"
