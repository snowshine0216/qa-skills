#!/usr/bin/env bash
# orchestrate.sh <input> [--batch <progress_json>] [--iteration N]
# Drives: phase1 → phase2 (exits after SPAWN_MANIFEST — SKILL.md agent resumes).
# On --iteration N: skips phase1, jumps to phase2 (re-plan after FAIL+revert).
# Signals handled (exit 0 on each; SKILL.md agent resumes):
#   SPAWN_MANIFEST:      → agent handles spawn + calls phase2 --post + phase4
#   CONFIRM_SPEC_CHANGE: → agent shows user proposed spec.js edit
#   CONFIRM_REVERT:      → agent shows commit + attempt N/3
#   SERVICE_UNAVAILABLE: → agent notifies user, marks pending_verification
#   ESCALATION_CHOICE:   → agent presents all 3 attempts to user
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SKILL_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"

RAW_INPUT="${1:-}"
shift || true

BATCH_PROGRESS_JSON=""
ITERATION=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --batch)
      [[ -n "${2:-}" ]] || { echo "Missing value for --batch" >&2; exit 1; }
      BATCH_PROGRESS_JSON="$2"
      shift 2
      ;;
    --iteration)
      [[ -n "${2:-}" ]] || { echo "Missing value for --iteration" >&2; exit 1; }
      ITERATION="$2"
      shift 2
      ;;
    *)
      echo "Unknown argument: $1" >&2
      echo "Usage: orchestrate.sh <input> [--batch <progress_json>] [--iteration N]" >&2
      exit 1
      ;;
  esac
done

# Derive TC_ID for RUN_DIR from env or input
TC_ID="${TC_ID:-}"
if [[ -z "$TC_ID" && -n "$RAW_INPUT" && -f "$RAW_INPUT" ]]; then
  # Parse TC_ID from report.md for RUN_DIR naming
  TC_ID=$(awk '
    /^\|/ {
      if ($0 ~ /^\|[| -]+\|$/) next
      gsub(/^\||\|$/, "")
      n = split($0, cols, "|")
      if (n < 4) next
      col1 = cols[1]; gsub(/^ +| +$/, "", col1)
      if (tolower(col1) == "tc id") next
      print col1
      exit
    }
  ' "$RAW_INPUT")
fi

SAFE_TC=$(printf '%s' "${TC_ID:-unknown}" | tr -cs 'a-zA-Z0-9._-' '-' | sed 's/-\+/-/g;s/^-//;s/-$//')
RUN_DIR="${REPO_ROOT}/output/fix-script-failure/${SAFE_TC}"
mkdir -p "$RUN_DIR/context"

export PROGRESS_JSON="$BATCH_PROGRESS_JSON"
export TC_ID
export SKILL_ROOT

run_phase() {
  local phase_script="$1"
  shift
  local output
  output="$("$phase_script" "$@" 2>&1)" || {
    echo "$output"
    exit 1
  }
  echo "$output"

  # Check for agent-exit signals
  if echo "$output" | grep -q "^SPAWN_MANIFEST:"; then
    # Always hand control back — caller is responsible for spawning from the manifest
    # and running the corresponding phase --post step (phase2 validation, phase4, etc.)
    exit 0
  fi

  if echo "$output" | grep -q "^CONFIRM_SPEC_CHANGE:"; then
    exit 0
  fi

  if echo "$output" | grep -q "^CONFIRM_REVERT:"; then
    exit 0
  fi

  if echo "$output" | grep -q "^SERVICE_UNAVAILABLE:"; then
    exit 0
  fi

  if echo "$output" | grep -q "^ESCALATION_CHOICE:"; then
    exit 0
  fi

  if echo "$output" | grep -q "^POSSIBLE_PROD_ISSUE:"; then
    exit 0
  fi
}

# Phase 1: init + branch (skip on re-entry iteration)
if [[ "$ITERATION" -eq 0 ]]; then
  run_phase "$SCRIPT_DIR/phase1.sh" "${RAW_INPUT:-}" "$RUN_DIR"
fi

# Learnings retrieval: surface relevant patterns for the planner
_lr_error_msg=$(jq -r '.justification // ""' "$RUN_DIR/context/init.json" 2>/dev/null || echo "")
_lr_spec_file=$(jq -r '.specFile // ""' "$RUN_DIR/context/init.json" 2>/dev/null || echo "")
node "$SKILL_ROOT/bin/learnings-search" \
  --mode=plan \
  --error-msg "$_lr_error_msg" \
  --spec-file "$_lr_spec_file" \
  --root "$SKILL_ROOT/learnings" \
  > "$RUN_DIR/context/relevant_patterns.json" 2>/dev/null \
  || echo "[]" > "$RUN_DIR/context/relevant_patterns.json"

# Phase 2: fix planning spawn
run_phase "$SCRIPT_DIR/phase2.sh" "$RUN_DIR"
