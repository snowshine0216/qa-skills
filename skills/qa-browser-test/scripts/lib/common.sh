#!/usr/bin/env bash

COMMON_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_ROOT="$(cd "${COMMON_DIR}/../.." && pwd)"
REPO_ROOT="$(cd "${SKILL_ROOT}/../.." && pwd)"

# Output directory: all artifacts under output/qa-browser-test/<run-id>/
RUNS_ROOT="${REPO_ROOT}/output/qa-browser-test"

run_dir() {
  printf '%s\n' "${RUNS_ROOT}/$1"
}

log_info() {
  printf '[%s] INFO  %s\n' "$(date +"%Y-%m-%dT%H:%M:%S")" "$*"
}

log_error() {
  printf '[%s] ERROR %s\n' "$(date +"%Y-%m-%dT%H:%M:%S")" "$*" >&2
}

# Validate that the gstack browser binary ($B) is available
check_browser_binary() {
  if [[ -z "${B:-}" ]]; then
    # Try common locations
    if command -v browse &>/dev/null; then
      export B="browse"
    elif [[ -x "$HOME/.gstack/bin/browse" ]]; then
      export B="$HOME/.gstack/bin/browse"
    else
      # Try gstack skill's find-browse discovery
      local found=""
      for MARKER in .claude .codex .agents; do
        local fb="$HOME/$MARKER/skills/gstack/browse/bin/find-browse"
        if [[ -x "$fb" ]]; then
          found="$("$fb" 2>/dev/null)" && break
        fi
        # Direct check for dist/browse
        local direct="$HOME/$MARKER/skills/gstack/browse/dist/browse"
        if [[ -x "$direct" ]]; then
          found="$direct" && break
        fi
      done
      if [[ -n "$found" ]]; then
        export B="$found"
      else
        log_error "gstack browser binary (\$B) not found. Set \$B or install gstack browser."
        return 1
      fi
    fi
  fi
  if ! command -v "$B" &>/dev/null && [[ ! -x "$B" ]]; then
    log_error "Browser binary not executable: $B"
    return 1
  fi
  log_info "Browser binary: $B"
}

# Validate credentials are available (env vars or --credentials flag)
check_credentials() {
  local cred_flag="${1:-}"
  if [[ -n "${QA_BROWSER_TEST_USER:-}" && -n "${QA_BROWSER_TEST_PASS:-}" ]]; then
    log_info "Credentials: env vars (user=${QA_BROWSER_TEST_USER})"
    return 0
  fi
  if [[ -n "${cred_flag}" ]]; then
    local user pass
    user="${cred_flag%%:*}"
    pass="${cred_flag#*:}"
    if [[ -z "${user}" || -z "${pass}" || "${user}" == "${cred_flag}" ]]; then
      log_error "Invalid --credentials format. Expected user:pass"
      return 1
    fi
    export QA_BROWSER_TEST_USER="${user}"
    export QA_BROWSER_TEST_PASS="${pass}"
    log_info "Credentials: --credentials flag (user=${user})"
    return 0
  fi
  log_error "No credentials found. Set QA_BROWSER_TEST_USER/QA_BROWSER_TEST_PASS or use --credentials user:pass"
  return 1
}
