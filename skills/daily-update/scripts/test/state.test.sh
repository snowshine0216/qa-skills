#!/usr/bin/env bash
# Unit tests for state.sh retry helpers
# Usage: bash skills/daily-update/scripts/test/state.test.sh
set -euo pipefail

PASS=0
FAIL=0

assert_eq() {
  local label="$1" expected="$2" actual="$3"
  if [[ "${expected}" == "${actual}" ]]; then
    printf '  PASS: %s\n' "${label}"
    PASS=$((PASS + 1))
  else
    printf '  FAIL: %s\n    expected: %s\n    actual:   %s\n' "${label}" "${expected}" "${actual}" >&2
    FAIL=$((FAIL + 1))
  fi
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TMP_ROOT="$(mktemp -d)"
trap 'rm -rf "${TMP_ROOT}"' EXIT

: > "${TMP_ROOT}/empty.env"

export RUNS_ROOT="${TMP_ROOT}/runs"
export DAILY_UPDATE_ENV_FILE="${TMP_ROOT}/empty.env"
export QA_SKILLS_HOME="${TMP_ROOT}/missing-home"

# shellcheck disable=SC1091
source "${SCRIPT_DIR}/../lib/common.sh"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/../lib/state.sh"

RUN_DATE="2026-04-22"
setup_run_dirs "${RUN_DATE}"
init_task_json "${RUN_DATE}"
init_run_json "${RUN_DATE}"

printf '\nTest: clear_run_error removes stale last_error after a retryable failure\n'
mark_phase_failed "${RUN_DATE}" "publish_confluence" 2 "publish command"
BEFORE_CLEAR="$(jq -c '.last_error' "$(run_dir "${RUN_DATE}")/run.json")"
clear_run_error "${RUN_DATE}"
AFTER_CLEAR="$(jq -c '.last_error' "$(run_dir "${RUN_DATE}")/run.json")"

assert_eq "last_error phase recorded" 'publish_confluence' "$(printf '%s' "${BEFORE_CLEAR}" | jq -r '.phase')"
assert_eq "last_error exit code recorded" '2' "$(printf '%s' "${BEFORE_CLEAR}" | jq -r '.exit_code')"
assert_eq "last_error cleared" 'null' "${AFTER_CLEAR}"

printf '\n%d passed, %d failed\n' "${PASS}" "${FAIL}"
[[ "${FAIL}" -eq 0 ]]