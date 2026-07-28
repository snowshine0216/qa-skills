#!/usr/bin/env bash

COMMON_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_ROOT="$(cd "${COMMON_DIR}/../.." && pwd)"

# CODE root vs DATA root — these are the same directory in the main checkout and
# DIFFERENT inside a linked worktree, and conflating them breaks both ways:
#
#   CODE_ROOT  where this checkout's scripts live. Must stay worktree-local, or
#              a worktree would execute the main checkout's (older) code.
#   REPO_ROOT  where run output goes. Must be the MAIN worktree root, or every
#              worktree writes its own output/ tree and the runs die with it.
CODE_ROOT="$(cd "${SKILL_ROOT}/../.." && pwd)"

# Resolve the MAIN worktree root, never the current worktree's root.
#
# Deriving REPO_ROOT from module location (the previous `cd "${SKILL_ROOT}/../.."`)
# meant every linked worktree wrote its own output/ tree, and deleting the
# worktree destroyed those runs with no trace anywhere.
#
# The resolver itself now lives in lib/run-trace/mainRoot.sh, shared with
# qa-browser-test, which had the identical bug. One rule, one bash
# implementation, matching lib/run-trace/paths.mjs on the node side.
# shellcheck source=/dev/null
source "${CODE_ROOT}/lib/run-trace/mainRoot.sh"
REPO_ROOT="${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "${COMMON_DIR}" "${SKILL_ROOT}/../..")}"

# Feature root: all runs of one feature under output/qa-plan-orchestrator/<issue-key>/runs/
RUNS_ROOT="${REPO_ROOT}/output/qa-plan-orchestrator"

# Run control flags (set by run.sh, exported to child scripts)
RUN_MODE="${RUN_MODE:-}"     # 'dry_run' | ''
DRY_RUN_FLAG="${DRY_RUN_FLAG:-}"  # '--dry-run' | ''

# CODE_ROOT, not REPO_ROOT: run this checkout's resolver, not the main one's.
RUN_TRACE_CLI="${CODE_ROOT}/lib/run-trace/cli/resolveRunDir.mjs"

# The FEATURE root — the parent of runs/. Not a run directory: since S0 a run
# lives at "$(feature_dir KEY)/runs/<run-id>". Use resolve_run_dir (write path)
# or latest_run_dir (read path) to get an actual run.
feature_dir() {
  printf '%s\n' "${RUNS_ROOT}/$1"
}

# WRITE path. Mints a new run, or resumes the unique unfinalized one. Refuses
# (exit 3) rather than forking a half-finished run; its stderr carries the exact
# resume command.
resolve_run_dir() {
  node "${RUN_TRACE_CLI}" --skill qa-plan-orchestrator --feature "$1" \
    --override-env FQPO_RUN_DIR "${@:2}"
}

# READ path. Never mints.
latest_run_dir() {
  node "${RUN_TRACE_CLI}" --skill qa-plan-orchestrator --feature "$1" --latest
}

log_info() {
  printf '[%s] INFO  %s\n' "$(date +"%Y-%m-%dT%H:%M:%S")" "$*"
}
