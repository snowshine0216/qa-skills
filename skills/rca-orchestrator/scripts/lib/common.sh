#!/usr/bin/env bash

COMMON_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_ROOT="$(cd "${COMMON_DIR}/../.." && pwd)"
CODE_ROOT="$(cd "${SKILL_ROOT}/../.." && pwd)"
# shellcheck source=/dev/null
source "${CODE_ROOT}/lib/run-trace/mainRoot.sh"
REPO_ROOT="${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "${COMMON_DIR}" "${SKILL_ROOT}/../..")}"

# Output directory: all artifacts under output/rca-orchestrator/<date>/
RUNS_ROOT="${REPO_ROOT}/output/rca-orchestrator"

# Required: set by caller or .env
OWNER_API_URL="${RCA_ORCHESTRATOR_OWNER_API_URL:-}"

# Run control flags exported by run.sh
RUN_MODE="${RUN_MODE:-}"           # 'dry_run' | ''
REUSE_OUTPUT="${REUSE_OUTPUT:-}"   # 'true' | ''

DEFAULT_RUN_TZ="${RCA_ORCHESTRATOR_TZ:-Asia/Shanghai}"

# Skill helper paths
JIRA_CLI_SCRIPTS="${CODE_ROOT}/skills/jira-cli/scripts"
BUILD_ADF_SH="${JIRA_CLI_SCRIPTS}/build-adf.sh"
OWNER_MANAGER_MAPPING="${SKILL_ROOT}/config/owner-manager-mapping.json"

run_dir() {
  printf '%s\n' "${RUNS_ROOT}/$1"
}

timestamp_utc() {
  date -u +"%Y-%m-%dT%H:%M:%SZ"
}

log_info() {
  printf '[%s] INFO  %s\n' "$(date +"%Y-%m-%dT%H:%M:%S")" "$*"
}

log_error() {
  printf '[%s] ERROR %s\n' "$(date +"%Y-%m-%dT%H:%M:%S")" "$*" >&2
}

setup_run_dirs() {
  local base
  base="$(run_dir "$1")"
  mkdir -p \
    "${base}/rca-input" \
    "${base}/rca" \
    "${base}/adf" \
    "${base}/comments"
}

phase_not_done() {
  local task_file status
  task_file="$(run_dir "$1")/task.json"
  [[ ! -f "${task_file}" ]] && return 0
  status=$(jq -r --arg p "$2" '.phases[$p].status // "pending"' "${task_file}")
  [[ "${status}" != "completed" ]]
}
