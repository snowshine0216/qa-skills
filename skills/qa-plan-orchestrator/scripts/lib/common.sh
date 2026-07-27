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
# worktree destroyed those runs with no trace anywhere. Three worktrees hold
# stranded runs right now.
#
# `--path-format=absolute` is REQUIRED: plain `--git-common-dir` answers the
# relative string '.git' from the main checkout, whose dirname is '.', which
# resolves against cwd — right by accident in the main checkout and wrong
# everywhere else. Mirrors lib/run-trace/paths.mjs; `pwd -P` matches its
# realpath canonicalization so bash and node never disagree on the root.
main_repo_root() {
  local common_dir dir gitdir
  common_dir="$(git -C "${COMMON_DIR}" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
  if [[ -n "${common_dir}" && "${common_dir}" == /* ]]; then
    (cd "$(dirname "${common_dir}")" && pwd -P)
    return 0
  fi

  # Filesystem fallback: walk up to the nearest .git — a DIRECTORY in the main
  # worktree, a FILE (containing `gitdir: <main>/.git/worktrees/<name>`) in a
  # linked one.
  dir="${COMMON_DIR}"
  while [[ "${dir}" != "/" ]]; do
    if [[ -d "${dir}/.git" ]]; then (cd "${dir}" && pwd -P); return 0; fi
    if [[ -f "${dir}/.git" ]]; then
      gitdir="$(sed -n 's/^gitdir: *//p' "${dir}/.git")"
      [[ "${gitdir}" == /* ]] || gitdir="${dir}/${gitdir}"
      if [[ -d "${gitdir}" ]]; then (cd "${gitdir}/../../.." && pwd -P); return 0; fi
    fi
    dir="$(dirname "${dir}")"
  done

  (cd "${SKILL_ROOT}/../.." && pwd -P)
}

REPO_ROOT="${QA_SKILLS_MAIN_ROOT:-$(main_repo_root)}"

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
