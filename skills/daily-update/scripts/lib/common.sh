#!/usr/bin/env bash

COMMON_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_ROOT="$(cd "${COMMON_DIR}/../.." && pwd)"
REPO_ROOT="$(cd "${SKILL_ROOT}/../.." && pwd)"

# Allow test overrides via env var
RUNS_ROOT="${RUNS_ROOT:-${REPO_ROOT}/output/daily-update}"

DEFAULT_RUN_TZ="${DAILY_UPDATE_TZ:-Asia/Shanghai}"

JIRA_CLI_SCRIPTS="${REPO_ROOT}/skills/jira-cli/scripts"
SOURCES_CONFIG="${SKILL_ROOT}/config/sources.json"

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

log_warn() {
  printf '[%s] WARN  %s\n' "$(date +"%Y-%m-%dT%H:%M:%S")" "$*" >&2
}

setup_run_dirs() {
  local base
  base="$(run_dir "$1")"
  mkdir -p \
    "${base}/context" \
    "${base}/context/user_materials" \
    "${base}/materials"
}

phase_not_done() {
  local task_file status
  task_file="$(run_dir "$1")/task.json"
  [[ ! -f "${task_file}" ]] && return 0
  status=$(jq -r --arg p "$2" '.phases[$p].status // "pending"' "${task_file}")
  [[ "${status}" != "completed" ]]
}
