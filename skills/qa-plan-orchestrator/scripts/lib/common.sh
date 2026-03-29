#!/usr/bin/env bash

COMMON_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_ROOT="$(cd "${COMMON_DIR}/../.." && pwd)"
REPO_ROOT="$(cd "${SKILL_ROOT}/../.." && pwd)"

# Output directory: all artifacts under output/qa-plan-orchestrator/<issue-key>/
RUNS_ROOT="${REPO_ROOT}/output/qa-plan-orchestrator"

# Run control flags (set by run.sh, exported to child scripts)
RUN_MODE="${RUN_MODE:-}"     # 'dry_run' | ''
DRY_RUN_FLAG="${DRY_RUN_FLAG:-}"  # '--dry-run' | ''

run_dir() {
  printf '%s\n' "${RUNS_ROOT}/$1"
}

log_info() {
  printf '[%s] INFO  %s\n' "$(date +"%Y-%m-%dT%H:%M:%S")" "$*"
}
