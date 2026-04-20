#!/usr/bin/env bash
# Unit tests for common.sh env-loading helpers
# Usage: bash skills/daily-update/scripts/test/common.test.sh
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
COMMON_SH="${SCRIPT_DIR}/../lib/common.sh"
TMP_ROOT="$(mktemp -d)"
trap 'rm -rf "${TMP_ROOT}"' EXIT

snapshot_env() {
  local env_file="$1"
  local qa_skills_home="$2"
  local preset_jira_email="${3:-}"

  (
    unset JIRA_BASE_URL JIRA_EMAIL JIRA_API_TOKEN DAILY_UPDATE_TZ DAILY_UPDATE_GH_USER DEFAULT_RUN_TZ
    export DAILY_UPDATE_ENV_FILE="${env_file}"
    export QA_SKILLS_HOME="${qa_skills_home}"
    if [[ -n "${preset_jira_email}" ]]; then
      export JIRA_EMAIL="${preset_jira_email}"
    fi
    # shellcheck disable=SC1090
    source "${COMMON_SH}"
    printf '%s|%s|%s|%s|%s|%s\n' \
      "${JIRA_BASE_URL:-}" \
      "${JIRA_EMAIL:-}" \
      "${JIRA_API_TOKEN:-}" \
      "${DAILY_UPDATE_TZ:-}" \
      "${DAILY_UPDATE_GH_USER:-}" \
      "${DEFAULT_RUN_TZ:-}"
  )
}

write_env_file() {
  local path="$1"
  cat > "${path}" <<'EOF'
JIRA_BASE_URL=https://jira.example.com
JIRA_EMAIL=qa@example.com
JIRA_API_TOKEN=token-from-file
DAILY_UPDATE_TZ=Asia/Tokyo
DAILY_UPDATE_GH_USER=octocat
EOF
}

write_minimal_env_file() {
  local path="$1"
  cat > "${path}" <<'EOF'
JIRA_BASE_URL=https://jira.example.com
JIRA_EMAIL=qa@example.com
JIRA_API_TOKEN=token-from-file
EOF
}

printf '\nTest: common.sh loads missing vars from env file\n'
ENV_FILE_1="${TMP_ROOT}/daily-update.env"
write_env_file "${ENV_FILE_1}"
RESULT="$(snapshot_env "${ENV_FILE_1}" "${TMP_ROOT}/missing-home")"
assert_eq "JIRA_BASE_URL loaded" "https://jira.example.com" "$(printf '%s' "${RESULT}" | cut -d'|' -f1)"
assert_eq "JIRA_EMAIL loaded" "qa@example.com" "$(printf '%s' "${RESULT}" | cut -d'|' -f2)"
assert_eq "JIRA_API_TOKEN loaded" "token-from-file" "$(printf '%s' "${RESULT}" | cut -d'|' -f3)"
assert_eq "DAILY_UPDATE_TZ loaded" "Asia/Tokyo" "$(printf '%s' "${RESULT}" | cut -d'|' -f4)"
assert_eq "DAILY_UPDATE_GH_USER loaded" "octocat" "$(printf '%s' "${RESULT}" | cut -d'|' -f5)"
assert_eq "DEFAULT_RUN_TZ follows env" "Asia/Tokyo" "$(printf '%s' "${RESULT}" | cut -d'|' -f6)"

printf '\nTest: common.sh does not override exported vars\n'
RESULT="$(snapshot_env "${ENV_FILE_1}" "${TMP_ROOT}/missing-home" "already-set@example.com")"
assert_eq "JIRA_EMAIL keeps exported value" "already-set@example.com" "$(printf '%s' "${RESULT}" | cut -d'|' -f2)"

printf '\nTest: common.sh tolerates missing optional keys\n'
ENV_FILE_2="${TMP_ROOT}/minimal.env"
write_minimal_env_file "${ENV_FILE_2}"
RESULT="$(snapshot_env "${ENV_FILE_2}" "${TMP_ROOT}/missing-home")"
assert_eq "required JIRA_EMAIL still loaded" "qa@example.com" "$(printf '%s' "${RESULT}" | cut -d'|' -f2)"
assert_eq "missing DAILY_UPDATE_GH_USER stays empty" "" "$(printf '%s' "${RESULT}" | cut -d'|' -f5)"
assert_eq "missing DAILY_UPDATE_TZ falls back to default" "Asia/Shanghai" "$(printf '%s' "${RESULT}" | cut -d'|' -f6)"

printf '\nTest: common.sh falls back to QA_SKILLS_HOME/.env\n'
HOME_DIR="${TMP_ROOT}/qa-home"
mkdir -p "${HOME_DIR}"
write_env_file "${HOME_DIR}/.env"
RESULT="$(snapshot_env "${TMP_ROOT}/does-not-exist.env" "${HOME_DIR}")"
assert_eq "fallback JIRA_EMAIL loaded" "qa@example.com" "$(printf '%s' "${RESULT}" | cut -d'|' -f2)"

printf '\n%d passed, %d failed\n' "${PASS}" "${FAIL}"
[[ "${FAIL}" -eq 0 ]]