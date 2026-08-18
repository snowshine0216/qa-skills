#!/usr/bin/env bash
set -euo pipefail

RAW_INPUT="${1:-}"
REFRESH_MODE="${2:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
CODE_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
# shellcheck source=/dev/null
source "${CODE_ROOT}/lib/run-trace/mainRoot.sh"
REPO_ROOT="${REPO_ROOT:-${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "${SCRIPT_DIR}")}}"

# Normalize input: accept Jira browse URLs (e.g. https://jira.example.com/browse/ABC-123) or issue key
ISSUE_KEY=""
if [[ "$RAW_INPUT" =~ ^[A-Za-z0-9]+-[0-9]+$ ]]; then
  ISSUE_KEY="$RAW_INPUT"
elif [[ "$RAW_INPUT" =~ /browse/([A-Za-z0-9]+-[0-9]+)(\?.*)?$ ]]; then
  ISSUE_KEY="${BASH_REMATCH[1]}"
elif [[ -n "$RAW_INPUT" ]]; then
  echo "Invalid issue_key or URL: $RAW_INPUT" >&2
  exit 1
fi

[[ -n "$ISSUE_KEY" ]] || { echo "Usage: orchestrate.sh <issue_key|jira_browse_url> [refresh_mode]" >&2; exit 1; }

RUN_DIR="${REPO_ROOT}/output/single-defects-analysis/${ISSUE_KEY}"
mkdir -p "$RUN_DIR/context" "$RUN_DIR/drafts"

export FEISHU_CHAT_ID="${FEISHU_CHAT_ID:-}"
export SELECTED_MODE="$REFRESH_MODE"

for PHASE in 0 1 2 3 4 5; do
  PHASE_SCRIPT="${SCRIPT_DIR}/phase${PHASE}.sh"
  [[ -x "$PHASE_SCRIPT" ]] || { echo "Missing phase script: $PHASE_SCRIPT" >&2; exit 1; }
  OUTPUT="$("$PHASE_SCRIPT" "$ISSUE_KEY" "$RUN_DIR" 2>&1)" || { echo "$OUTPUT"; exit 1; }
  echo "$OUTPUT"

  if [[ "$PHASE" == "0" ]] && echo "$OUTPUT" | grep -q "PHASE0_USE_EXISTING"; then
    echo "Using existing plan."
    exit 0
  fi

  if [[ "$PHASE" == "2" ]] && echo "$OUTPUT" | grep -q "SPAWN_MANIFEST:"; then
    MANIFEST_PATH="$(echo "$OUTPUT" | sed -n 's/^SPAWN_MANIFEST:[[:space:]]*//p' | head -n1)"
    if [[ -n "$MANIFEST_PATH" ]]; then
      if [[ "${TEST_SPAWN_OUTPUT_MODE:-}" != "materialize" ]]; then
        echo "SPAWN_ORCHESTRATOR: $MANIFEST_PATH"
        # Phase 4 and 5 are handled by the orchestrating agent per SKILL.md — excluded from SPAWN_RESUME_CMD
        echo "SPAWN_RESUME_CMD: bash $SCRIPT_DIR/phase2.sh $ISSUE_KEY $RUN_DIR --post && bash $SCRIPT_DIR/phase3.sh $ISSUE_KEY $RUN_DIR"
        exit 0
      fi
      node "${SCRIPT_DIR}/lib/spawn-stub.mjs" "$MANIFEST_PATH"
      "$PHASE_SCRIPT" "$ISSUE_KEY" "$RUN_DIR" --post
    fi
  fi

  if echo "$OUTPUT" | grep -q "SPAWN_MANIFEST:" && [[ "$PHASE" == "4" || "$PHASE" == "5" ]]; then
    MANIFEST_PATH="$(echo "$OUTPUT" | sed -n 's/^SPAWN_MANIFEST:[[:space:]]*//p' | head -n1)"
    if [[ -n "$MANIFEST_PATH" ]]; then
      if [[ "${TEST_SPAWN_OUTPUT_MODE:-}" != "materialize" ]]; then
        echo "SPAWN_ORCHESTRATOR: $MANIFEST_PATH"
        echo "SPAWN_RESUME_CMD: bash $SCRIPT_DIR/phase${PHASE}.sh $ISSUE_KEY $RUN_DIR --post"
        exit 0
      fi
      node "${SCRIPT_DIR}/spawn_from_manifest.mjs" "$MANIFEST_PATH" --cwd "$RUN_DIR"
      "$PHASE_SCRIPT" "$ISSUE_KEY" "$RUN_DIR" --post
    fi
  fi
done
