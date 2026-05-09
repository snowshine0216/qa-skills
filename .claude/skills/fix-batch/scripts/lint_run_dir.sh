#!/usr/bin/env bash
# lint_run_dir.sh <run_dir> --outcome <completed|failed|prod_issue|push_error|timeout>
#
# Per-TC artifact guard for fix-batch. Run AFTER a TC iteration finishes,
# BEFORE marking the entry final in progress.json. Fails (exit 1) if the
# claimed outcome is inconsistent with the artifacts on disk.
#
# Rules:
#   completed → init.json + fix_plan.json + iteration history with
#               history[-1].commitSha + wdio_raw.txt without "--- Failed Summary ---"
#   failed     → init.json + at least one history attempt
#   prod_issue → init.json (no commit required)
#   push_error → init.json + history[-1].commitSha
#   timeout    → init.json + at least one history attempt
set -euo pipefail

RUN_DIR="${1:-}"
shift || true

OUTCOME=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --outcome)
      [[ -n "${2:-}" ]] || { echo "ERROR: --outcome requires a value" >&2; exit 1; }
      OUTCOME="$2"
      shift 2
      ;;
    *)
      echo "ERROR: unknown argument: $1" >&2
      exit 1
      ;;
  esac
done

[[ -n "$RUN_DIR" ]] || { echo "Usage: lint_run_dir.sh <run_dir> --outcome <state>" >&2; exit 1; }
[[ -n "$OUTCOME" ]] || { echo "ERROR: --outcome is required" >&2; exit 1; }
[[ -d "$RUN_DIR" ]] || { echo "ERROR: run dir does not exist: $RUN_DIR" >&2; exit 1; }

CONTEXT_DIR="$RUN_DIR/context"
INIT="$CONTEXT_DIR/init.json"
ITER="$CONTEXT_DIR/iteration.json"
PLAN="$CONTEXT_DIR/fix_plan.json"
RAW="$CONTEXT_DIR/wdio_raw.txt"

errors=()

require_init() {
  [[ -f "$INIT" ]] || errors+=("missing init.json at $INIT")
}

require_history_attempt() {
  if [[ ! -f "$ITER" ]]; then
    errors+=("missing iteration.json at $ITER")
    return
  fi
  local len
  len=$(jq -r '.history | length' "$ITER" 2>/dev/null || echo "0")
  [[ "$len" -ge 1 ]] || errors+=("iteration history is empty — no attempt was recorded")
}

require_commit_sha() {
  [[ -f "$ITER" ]] || { errors+=("missing iteration.json at $ITER"); return; }
  local sha
  sha=$(jq -r '.history[-1].commitSha // empty' "$ITER" 2>/dev/null || echo "")
  [[ -n "$sha" && "$sha" != "null" ]] || errors+=("history[-1].commitSha is missing — no commit recorded")
}

require_fix_plan() {
  [[ -f "$PLAN" ]] || errors+=("missing fix_plan.json at $PLAN")
}

require_wdio_pass() {
  [[ -f "$RAW" ]] || { errors+=("missing wdio_raw.txt — verify step did not run"); return; }
  if grep -q "^--- Failed Summary ---" "$RAW"; then
    errors+=("wdio_raw.txt still contains a Failed Summary — outcome=completed is inconsistent")
  fi
}

check_no_pause_marker() {
  [[ -f "$INIT" ]] || return 0  # init check already reported
  local spec_repo spec_file candidate
  spec_repo="$(jq -r '.specRepo // empty' "$INIT" 2>/dev/null || echo "")"
  spec_file="$(jq -r '.specFile // empty' "$INIT" 2>/dev/null || echo "")"
  [[ -n "$spec_repo" && -n "$spec_file" ]] || return 0
  for candidate in \
      "$spec_repo/tests/wdio/specs/$spec_file" \
      "$spec_repo/tests/wdio/specs/regression/$spec_file"; do
    if [[ -f "$candidate" ]]; then
      if grep -q "\[fsf-pause-begin\]" "$candidate"; then
        errors+=("spec file still contains [fsf-pause-begin] marker: $candidate — run remove_pause.mjs first")
      fi
      return
    fi
  done
}

case "$OUTCOME" in
  completed)
    require_init
    require_fix_plan
    require_history_attempt
    require_commit_sha
    require_wdio_pass
    check_no_pause_marker
    ;;
  failed|timeout)
    require_init
    require_history_attempt
    ;;
  prod_issue)
    require_init
    ;;
  push_error)
    require_init
    require_commit_sha
    check_no_pause_marker
    ;;
  *)
    echo "ERROR: unknown outcome: $OUTCOME (expected completed|failed|prod_issue|push_error|timeout)" >&2
    exit 1
    ;;
esac

if [[ ${#errors[@]} -gt 0 ]]; then
  echo "ARTIFACT_GUARD_FAILED: outcome=$OUTCOME inconsistent with run dir contents" >&2
  for e in "${errors[@]}"; do
    echo "  - $e" >&2
  done
  exit 1
fi

echo "ARTIFACT_GUARD_OK: outcome=$OUTCOME"
exit 0
