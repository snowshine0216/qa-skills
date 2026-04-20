#!/usr/bin/env bash

COMMON_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_ROOT="$(cd "${COMMON_DIR}/../.." && pwd)"
REPO_ROOT="$(cd "${SKILL_ROOT}/../.." && pwd)"

daily_update_env_file() {
  local env_file
  env_file="${DAILY_UPDATE_ENV_FILE:-${REPO_ROOT}/.env}"
  [ -f "${env_file}" ] || env_file="${QA_SKILLS_HOME:-$HOME/.qa-skills}/.env"
  [[ -f "${env_file}" ]] && printf '%s\n' "${env_file}"
}

read_env_var() {
  local key="$1"
  local file="$2"
  awk -F= -v key="$key" '
    $0 ~ "^[[:space:]]*" key "[[:space:]]*=" {
      value = substr($0, index($0, "=") + 1)
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", value)
      gsub(/^"|"$/, "", value)
      gsub(/^'"'"'|'"'"'$/, "", value)
      print value
    }
  ' "$file" | tail -n1
}

export_missing_env_var() {
  local key="$1"
  local file="$2"
  local value
  [[ -n "${!key:-}" ]] && return 0
  value="$(read_env_var "$key" "$file")"
  [[ -n "${value}" ]] && export "$key=$value"
  return 0
}

load_daily_update_env() {
  local env_file
  env_file="$(daily_update_env_file)"
  [[ -n "${env_file}" ]] || return 0

  export_missing_env_var DAILY_UPDATE_TZ "${env_file}"
  export_missing_env_var DAILY_UPDATE_GH_USER "${env_file}"
  export_missing_env_var JIRA_BASE_URL "${env_file}"
  export_missing_env_var JIRA_EMAIL "${env_file}"
  export_missing_env_var JIRA_API_TOKEN "${env_file}"
}

load_daily_update_env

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
