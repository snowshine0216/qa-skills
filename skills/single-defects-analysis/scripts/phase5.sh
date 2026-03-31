#!/usr/bin/env bash
set -euo pipefail

ISSUE_KEY="${1:-}"
RUN_DIR="${2:-}"
POST_MODE="${3:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
CONTEXT_DIR="$RUN_DIR/context"
DRAFT_FILE="$RUN_DIR/drafts/${ISSUE_KEY}_TESTING_PLAN_DRAFT.md"
PLAN_FILE="$RUN_DIR/${ISSUE_KEY}_TESTING_PLAN.md"
REVIEW_NOTES="$CONTEXT_DIR/plan_review_notes.md"
HANDOFF_FILE="$RUN_DIR/tester_handoff.json"

[[ -n "$ISSUE_KEY" && -n "$RUN_DIR" ]] || { echo "Usage: phase5.sh <issue_key> <run_dir> [--post]" >&2; exit 1; }

if [[ "$POST_MODE" == "--post" ]]; then
  # --post: promote draft to final plan, append reviewer notes, update handoff, legacy copy
  [[ -f "$DRAFT_FILE" ]] || { echo "Missing draft: $DRAFT_FILE" >&2; exit 1; }

  cp "$DRAFT_FILE" "$PLAN_FILE"

  if [[ -f "$REVIEW_NOTES" ]]; then
    printf '\n---\n\n## Reviewer Notes\n\n' >>"$PLAN_FILE"
    # Strip leading "## Reviewer Notes" heading if the agent included it to avoid duplication
    sed '/^## Reviewer Notes[[:space:]]*$/d' "$REVIEW_NOTES" >>"$PLAN_FILE"
  fi

  TS="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"

  if command -v jq >/dev/null 2>&1; then
    # Update task.json / run.json if they exist
    [[ -f "$RUN_DIR/task.json" ]] && jq '.testing_plan_generated_at = "'"$TS"'" | .overall_status = "completed" | .current_phase = "phase5_done" | .updated_at = "'"$TS"'"' "$RUN_DIR/task.json" >"$RUN_DIR/task.json.tmp" && mv "$RUN_DIR/task.json.tmp" "$RUN_DIR/task.json"
    [[ -f "$RUN_DIR/run.json" ]] && jq '.output_generated_at = "'"$TS"'" | .updated_at = "'"$TS"'"' "$RUN_DIR/run.json" >"$RUN_DIR/run.json.tmp" && mv "$RUN_DIR/run.json.tmp" "$RUN_DIR/run.json"

    # Parse review score from notes file
    REVIEW_SCORE=null
    REVIEW_NOTES_PATH=null
    if [[ -f "$REVIEW_NOTES" ]]; then
      SCORE_LINE="$(grep -iE 'Score[[:space:]]*[:\-][[:space:]]*[0-9]{1,2}[[:space:]]*/[[:space:]]*10' "$REVIEW_NOTES" | head -n1 || true)"
      SCORE_RAW="$(printf '%s\n' "$SCORE_LINE" | grep -oE '[0-9]{1,2}' | head -n1 || true)"
      if [[ "$SCORE_RAW" =~ ^[0-9]{1,2}$ ]] && (( SCORE_RAW >= 1 && SCORE_RAW <= 10 )); then
        REVIEW_SCORE="$SCORE_RAW"
      else
        REVIEW_SCORE=null
      fi
      REVIEW_NOTES_PATH="$REVIEW_NOTES"
    fi

    # Update tester_handoff.json with final plan path, review score, and review notes path
    if [[ -f "$HANDOFF_FILE" ]]; then
      REVIEW_SCORE_ARG="${REVIEW_SCORE:-null}"
      if [[ "$REVIEW_SCORE_ARG" == "null" ]]; then
        jq --arg plan_path "$PLAN_FILE" \
           --arg notes_path "${REVIEW_NOTES_PATH:-}" \
           --arg ts "$TS" \
           '.testing_plan_path = $plan_path | .review_notes_path = (if $notes_path == "" then null else $notes_path end) | .review_score = null | .updated_at = $ts' \
           "$HANDOFF_FILE" >"$HANDOFF_FILE.tmp" && mv "$HANDOFF_FILE.tmp" "$HANDOFF_FILE"
      else
        jq --arg plan_path "$PLAN_FILE" \
           --arg notes_path "$REVIEW_NOTES_PATH" \
           --argjson score "$REVIEW_SCORE_ARG" \
           --arg ts "$TS" \
           '.testing_plan_path = $plan_path | .review_notes_path = $notes_path | .review_score = $score | .updated_at = $ts' \
           "$HANDOFF_FILE" >"$HANDOFF_FILE.tmp" && mv "$HANDOFF_FILE.tmp" "$HANDOFF_FILE"
      fi
    fi

    RISK_LEVEL="$(jq -r '.risk_level // "medium"' "$CONTEXT_DIR/fc_risk.json" 2>/dev/null || echo "medium")"

    # Legacy copy to workspace-reporter (final plan with reviewer notes)
    REPO_ROOT="$(cd "$SKILL_ROOT/../../.." && pwd)"
    LEGACY_DIR="$REPO_ROOT/workspace-reporter/projects/defects-analysis/$ISSUE_KEY"
    LEGACY_PLAN_PATH="$LEGACY_DIR/${ISSUE_KEY}_TESTING_PLAN.md"
    if [[ -d "$REPO_ROOT/workspace-reporter" ]]; then
      mkdir -p "$LEGACY_DIR"
      cp "$PLAN_FILE" "$LEGACY_PLAN_PATH"
      if [[ -f "$HANDOFF_FILE" ]]; then
        LEGACY_SCORE_ARG="${REVIEW_SCORE:-null}"
        if [[ "$LEGACY_SCORE_ARG" == "null" ]]; then
          jq --arg plan_path "$LEGACY_PLAN_PATH" \
             --arg notes_path "${REVIEW_NOTES_PATH:-}" \
             --arg ts "$TS" \
             '.testing_plan_path = $plan_path | .review_notes_path = (if $notes_path == "" then null else $notes_path end) | .review_score = null | .updated_at = $ts' \
             "$HANDOFF_FILE" >"$LEGACY_DIR/tester_handoff.json.tmp" && mv "$LEGACY_DIR/tester_handoff.json.tmp" "$LEGACY_DIR/tester_handoff.json"
        else
          jq --arg plan_path "$LEGACY_PLAN_PATH" \
             --arg notes_path "$REVIEW_NOTES_PATH" \
             --argjson score "$LEGACY_SCORE_ARG" \
             --arg ts "$TS" \
             '.testing_plan_path = $plan_path | .review_notes_path = $notes_path | .review_score = $score | .updated_at = $ts' \
             "$HANDOFF_FILE" >"$LEGACY_DIR/tester_handoff.json.tmp" && mv "$LEGACY_DIR/tester_handoff.json.tmp" "$LEGACY_DIR/tester_handoff.json"
        fi
      fi
    fi
  else
    RISK_LEVEL="medium"
    REPO_ROOT="$(cd "$SKILL_ROOT/../../.." && pwd)"
    LEGACY_DIR="$REPO_ROOT/workspace-reporter/projects/defects-analysis/$ISSUE_KEY"
    if [[ -d "$REPO_ROOT/workspace-reporter" ]]; then
      mkdir -p "$LEGACY_DIR"
      cp "$PLAN_FILE" "$LEGACY_DIR/${ISSUE_KEY}_TESTING_PLAN.md"
    fi
  fi

  # Feishu notification (moved from phase4)
  if [[ -n "${FEISHU_CHAT_ID:-}" ]]; then
    node "$(cd "$SKILL_ROOT/../.." && pwd)/bin/feishu-send" "$FEISHU_CHAT_ID" \
      "Defect analysis complete for ${ISSUE_KEY}. Risk: ${RISK_LEVEL}. Plan: ${PLAN_FILE}" || true
  fi

  echo "PHASE5_DONE"
  exit 0
fi

# Initial run: emit spawn manifest for qa-reviewer
[[ -f "$DRAFT_FILE" ]] || { echo "Missing draft: $DRAFT_FILE" >&2; exit 1; }

node "$SCRIPT_DIR/lib/build_review_spawn_manifest.mjs" "$ISSUE_KEY" "$RUN_DIR"
