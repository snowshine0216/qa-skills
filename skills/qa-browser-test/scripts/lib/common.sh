#!/usr/bin/env bash

# Parameter expansion, not `dirname`: see run.sh's prologue for the measurement.
# Sourcing this file cost ~1.05s under two concurrent suite runs against ~0.25s
# for a bare bash, almost all of it external execs. `if` rather than `x && y`
# because callers source this under `set -e`.
_qbt_src="${BASH_SOURCE[0]}"
_qbt_dir="${_qbt_src%/*}"
if [[ "${_qbt_dir}" == "${_qbt_src}" ]]; then
  _qbt_dir='.'
elif [[ -z "${_qbt_dir}" ]]; then
  _qbt_dir='/'
fi
COMMON_DIR="$(cd "${_qbt_dir}" && pwd)"
unset _qbt_src _qbt_dir
SKILL_ROOT="$(cd "${COMMON_DIR}/../.." && pwd)"

# CODE root vs DATA root — the same directory in the main checkout and DIFFERENT
# inside a linked worktree, and conflating them breaks both ways:
#
#   CODE_ROOT  where this checkout's scripts live. Must stay worktree-local, or
#              a worktree would execute the main checkout's (older) code.
#   REPO_ROOT  where run output goes. Must be the MAIN worktree root, or every
#              worktree writes its own output/ tree and the runs die with it.
#              BCIN-8194's events.jsonl still records manifest paths under
#              .claude/worktrees/bcin-8194-browser-test/ — this bug, on disk.
CODE_ROOT="$(cd "${SKILL_ROOT}/../.." && pwd)"

# shellcheck source=/dev/null
source "${CODE_ROOT}/lib/run-trace/mainRoot.sh"
REPO_ROOT="${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "${COMMON_DIR}" "${SKILL_ROOT}/../..")}"

# CODE_ROOT, not REPO_ROOT: run this checkout's resolver, not the main one's.
RUN_TRACE_CLI="${CODE_ROOT}/lib/run-trace/cli/resolveRunDir.mjs"

# Feature root: all runs of one feature under output/qa-browser-test/<issue-key>/runs/
RUNS_ROOT="${REPO_ROOT}/output/qa-browser-test"

# The FEATURE root — the parent of runs/. Not a run directory: a run lives at
# "$(feature_dir KEY)/runs/<run-id>". Use resolve_run_dir (write path) or
# latest_run_dir (read path) to get an actual run.
feature_dir() {
  printf '%s\n' "${RUNS_ROOT}/$1"
}

# WRITE path. Mints a new run, or resumes the unique unfinalized one. Refuses
# (exit 3) rather than forking a half-finished run; its stderr carries the exact
# resume command.
resolve_run_dir() {
  node "${RUN_TRACE_CLI}" --skill qa-browser-test --feature "$1" \
    --override-env QA_BROWSER_RUN_DIR "${@:2}"
}

# READ path. Never mints.
latest_run_dir() {
  node "${RUN_TRACE_CLI}" --skill qa-browser-test --feature "$1" --latest
}

log_info() {
  printf '[%s] INFO  %s\n' "$(date +"%Y-%m-%dT%H:%M:%S")" "$*"
}

log_error() {
  printf '[%s] ERROR %s\n' "$(date +"%Y-%m-%dT%H:%M:%S")" "$*" >&2
}
