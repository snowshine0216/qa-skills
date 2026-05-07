#!/usr/bin/env bash

jira_repo_root() {
  if [[ -n "${JIRA_SKILL_REPO_ROOT:-}" ]]; then
    printf '%s\n' "$JIRA_SKILL_REPO_ROOT"
    return
  fi
  local script_dir
  script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
  cd "$script_dir/../../../.." && pwd
}

jira_env_file() {
  local script_dir repo_root
  script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
  # Lookup order: 1) skill-folder .env  2) repo-root .env  3) worktree-main .env  4) ~/.qa-skills/.env
  JIRA_ENV_FILE="${JIRA_ENV_FILE:-$script_dir/../.env}"
  [ -f "$JIRA_ENV_FILE" ] || JIRA_ENV_FILE="$(cd "$script_dir/../../../.." && pwd)/.env"
  [ -f "$JIRA_ENV_FILE" ] || {
    local common_dir main_root
    common_dir=$(git -C "$script_dir" rev-parse --git-common-dir 2>/dev/null) || common_dir=""
    if [[ -n "$common_dir" ]]; then
      # `git -C $X rev-parse --git-common-dir` returns a path relative to $X when not absolute
      if [[ "$common_dir" != /* ]]; then
        common_dir="$script_dir/$common_dir"
      fi
      main_root=$(cd "$common_dir/.." && pwd 2>/dev/null) || main_root=""
      if [[ -n "$main_root" && -f "$main_root/.env" ]]; then
        # Guard: verify the resolved root is actually inside a git work tree
        # before accepting its .env. This prevents loading credentials from an
        # unrelated repo in nested-git or submodule layouts.
        if git -C "$main_root" rev-parse --is-inside-work-tree 2>/dev/null | grep -q '^true$'; then
          JIRA_ENV_FILE="$main_root/.env"
        fi
      fi
    fi
  }
  [ -f "$JIRA_ENV_FILE" ] || JIRA_ENV_FILE="${QA_SKILLS_HOME:-$HOME/.qa-skills}/.env"
  [[ -f "$JIRA_ENV_FILE" ]] && printf '%s\n' "$JIRA_ENV_FILE"
}

jira_read_env_var() {
  local key=$1
  local file=$2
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

load_jira_env() {
  # Only skip file loading if BOTH token AND base URL are already exported
  if [[ -n "${JIRA_API_TOKEN:-}" && -n "${JIRA_BASE_URL:-}" ]]; then
    return 0
  fi
  local env_file token base_url
  env_file=$(jira_env_file)
  [[ -n "$env_file" ]] || {
    echo "Unable to find Jira .env file in skill folder or repo root" >&2
    return 1
  }
  token=$(jira_read_env_var JIRA_API_TOKEN "$env_file")
  base_url=$(jira_read_env_var JIRA_BASE_URL "$env_file")
  [[ -n "$token" ]] || {
    echo "JIRA_API_TOKEN is missing from $env_file" >&2
    return 1
  }
  export JIRA_API_TOKEN="$token"
  [[ -n "$base_url" ]] && export JIRA_BASE_URL="$base_url"
}
