#!/usr/bin/env bash
set -euo pipefail

ISSUE_KEY="${1:-}"
RUN_DIR="${2:-}"
POST_MODE="${3:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONTEXT_DIR="$RUN_DIR/context"
HANDOFF_FILE="$RUN_DIR/tester_handoff.json"
DRAFT_FILE="$RUN_DIR/drafts/${ISSUE_KEY}_TESTING_PLAN_DRAFT.md"

[[ -n "$ISSUE_KEY" && -n "$RUN_DIR" ]] || { echo "Usage: phase4.sh <issue_key> <run_dir> [--post]" >&2; exit 1; }

if [[ "$POST_MODE" == "--post" ]]; then
  # --post: write tester_handoff.json after agent wrote the draft
  [[ -f "$DRAFT_FILE" ]] || { echo "Missing draft: $DRAFT_FILE" >&2; exit 1; }
  [[ -f "$CONTEXT_DIR/issue_summary.json" ]] || { echo "Missing issue_summary.json" >&2; exit 1; }
  [[ -f "$CONTEXT_DIR/fc_risk.json" ]] || { echo "Missing fc_risk.json" >&2; exit 1; }

  TS="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
  if command -v jq >/dev/null 2>&1; then
    [[ -f "$RUN_DIR/task.json" ]] && jq '.analysis_ready_at = "'"$TS"'" | .overall_status = "draft_ready" | .current_phase = "phase4_done" | .updated_at = "'"$TS"'"' "$RUN_DIR/task.json" >"$RUN_DIR/task.json.tmp" && mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"
    [[ -f "$RUN_DIR/run.json" ]] && jq '.updated_at = "'"$TS"'"' "$RUN_DIR/run.json" >"$RUN_DIR/run.json.tmp" && mv "$RUN_DIR/run.json.tmp" "$RUN_DIR/run.json"

    RISK_LEVEL="$(jq -r '.risk_level // "medium"' "$CONTEXT_DIR/fc_risk.json")"
    FC_STEPS="$(jq -r '.fc_steps_count // 3' "$CONTEXT_DIR/fc_risk.json")"
    EXPLORATORY="$(jq -r 'if .risk_level == "medium" or .risk_level == "high" or .risk_level == "critical" then true else false end' "$CONTEXT_DIR/fc_risk.json")"
    AFFECTED_DOMAINS="$(jq -c '.domains // []' "$CONTEXT_DIR/affected_domains.json" 2>/dev/null || echo '[]')"
    jq -n \
      --arg issue_key "$ISSUE_KEY" \
      --arg draft_path "$DRAFT_FILE" \
      --arg risk "$RISK_LEVEL" \
      --argjson fc_steps "$FC_STEPS" \
      --argjson exploratory "$EXPLORATORY" \
      --argjson domains "$AFFECTED_DOMAINS" \
      --arg generated_at "$TS" \
      '{issue_key:$issue_key,draft_path:$draft_path,risk_level:$risk,fc_steps_count:$fc_steps,exploratory_required:$exploratory,affected_domains:$domains,generated_at:$generated_at,review_score:null,review_notes_path:null}' \
      >"$HANDOFF_FILE"
  else
    echo '{"issue_key":"'"$ISSUE_KEY"'","draft_path":"'"$DRAFT_FILE"'","risk_level":"medium","fc_steps_count":3,"exploratory_required":true,"affected_domains":[],"generated_at":"'"$TS"'","review_score":null,"review_notes_path":null}' >"$HANDOFF_FILE"
  fi

  echo "PHASE4_DONE"
  exit 0
fi

# Initial run: emit spawn manifest for agent-driven plan generation
[[ -f "$CONTEXT_DIR/issue_summary.json" ]] || { echo "Missing issue_summary.json" >&2; exit 1; }
[[ -f "$CONTEXT_DIR/fc_risk.json" ]] || { echo "Missing fc_risk.json" >&2; exit 1; }

node "$SCRIPT_DIR/lib/build_plan_spawn_manifest.mjs" "$ISSUE_KEY" "$RUN_DIR"
