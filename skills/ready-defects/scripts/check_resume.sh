#!/usr/bin/env bash
set -euo pipefail

RUN_KEY="${1:-}"
RUN_DIR="${2:-}"

[[ -n "$RUN_KEY" && -n "$RUN_DIR" ]] || { echo "Usage: check_resume.sh <run_key> <run_dir>" >&2; exit 1; }

if [[ ! -d "$RUN_DIR" ]]; then
  echo "REPORT_STATE=FRESH"
  exit 0
fi

AGGREGATE_REPORT="${RUN_DIR}/${RUN_KEY}_AGGREGATE_REPORT.md"
TASK_JSON="${RUN_DIR}/task.json"

if [[ -f "$AGGREGATE_REPORT" ]]; then
  echo "REPORT_STATE=REPORT_EXISTS"
  exit 0
fi

if [[ -f "$TASK_JSON" ]] && command -v jq >/dev/null 2>&1; then
  total="$(jq '.total_defects // 0' "$TASK_JSON" 2>/dev/null || echo 0)"
  completed="$(jq '[.defects // {} | to_entries[] | select(.value.analysis_status == "completed")] | length' "$TASK_JSON" 2>/dev/null || echo 0)"
  if [[ "$total" -gt 0 && "$completed" -ge "$total" ]]; then
    echo "REPORT_STATE=PLANS_COMPLETE"
    exit 0
  elif [[ "$completed" -gt 0 ]]; then
    echo "REPORT_STATE=PLANS_PARTIAL"
    exit 0
  fi
fi

if [[ -f "${RUN_DIR}/context/jira_raw.json" ]]; then
  echo "REPORT_STATE=CONTEXT_ONLY"
  exit 0
fi

echo "REPORT_STATE=FRESH"
