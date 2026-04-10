#!/usr/bin/env bash
# Unit tests for build_context.sh
# Usage: bash skills/daily-update/scripts/test/build_context.test.sh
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

assert_contains() {
  local label="$1" needle="$2" haystack="$3"
  if printf '%s' "${haystack}" | grep -qF "${needle}"; then
    printf '  PASS: %s\n' "${label}"
    PASS=$((PASS + 1))
  else
    printf '  FAIL: %s\n    expected to contain: %s\n    actual: %s\n' "${label}" "${needle}" "${haystack}" >&2
    FAIL=$((FAIL + 1))
  fi
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BUILD_CONTEXT="${SCRIPT_DIR}/../lib/build_context.sh"

setup_fixtures() {
  local dir="$1"
  mkdir -p "${dir}/context"

  # jira_activity.json: 2 issues
  jq -n '[
    {"key":"QA-1","summary":"Fix flaky test","status":"Done","type":"Bug","priority":"High","url":"https://jira.example.com/browse/QA-1"},
    {"key":"QA-2","summary":"Add automation","status":"In Progress","type":"Story","priority":"Medium","url":"https://jira.example.com/browse/QA-2"}
  ]' > "${dir}/context/jira_activity.json"

  # confluence_activity.json: 1 page
  jq -n '[
    {"id":"123","title":"Release Notes","space":"TEAM","version":3,"last_modified":"2026-04-10T07:00:00Z","url":"https://confluence.example.com/page/123"}
  ]' > "${dir}/context/confluence_activity.json"

  # github_activity.json: 1 repo with 2 commits and 1 PR
  jq -n '[
    {
      "repo": "mstr-kiai/qa-skills",
      "commits": [
        {"sha":"abc1234","message":"fix: remove flaky assertion","url":"https://github.com/mstr-kiai/qa-skills/commit/abc1234","date":"2026-04-10T07:00:00Z"},
        {"sha":"def5678","message":"chore: update deps","url":"https://github.com/mstr-kiai/qa-skills/commit/def5678","date":"2026-04-10T06:00:00Z"}
      ],
      "pull_requests": [
        {"number":42,"title":"feat: new skill","state":"open","url":"https://github.com/mstr-kiai/qa-skills/pull/42"}
      ],
      "reviews": [],
      "comments": []
    }
  ]' > "${dir}/context/github_activity.json"
}

# ---- Test 1: context.json is created ----
printf '\nTest: context.json is created\n'
TMP1="$(mktemp -d)"
trap 'rm -rf "${TMP1}"' EXIT
setup_fixtures "${TMP1}"

bash "${BUILD_CONTEXT}" "2026-04-10" "${TMP1}"

assert_eq "context.json exists" "true" "$([[ -f "${TMP1}/context/context.json" ]] && echo true || echo false)"

# ---- Test 2: stats are correct ----
printf '\nTest: stats counts are correct\n'
CTX="$(cat "${TMP1}/context/context.json")"
assert_eq "jira_issues_touched=2" "2" "$(printf '%s' "${CTX}" | jq '.stats.jira_issues_touched')"
assert_eq "confluence_pages_edited=1" "1" "$(printf '%s' "${CTX}" | jq '.stats.confluence_pages_edited')"
assert_eq "github_commits=2" "2" "$(printf '%s' "${CTX}" | jq '.stats.github_commits')"
assert_eq "github_prs=1" "1" "$(printf '%s' "${CTX}" | jq '.stats.github_prs')"

# ---- Test 3: run_date is embedded ----
printf '\nTest: run_date is embedded\n'
assert_eq "run_date" "2026-04-10" "$(printf '%s' "${CTX}" | jq -r '.run_date')"

# ---- Test 4: sources are present ----
printf '\nTest: sources structure is present\n'
assert_contains "jira.count=2" '"count": 2' "${CTX}"
assert_contains "confluence.count=1" '"count": 1' "${CTX}"
assert_contains "github activity present" 'mstr-kiai/qa-skills' "${CTX}"

# ---- Test 5: handles empty sources gracefully ----
printf '\nTest: handles empty sources gracefully\n'
TMP2="$(mktemp -d)"
trap 'rm -rf "${TMP1}" "${TMP2}"' EXIT
mkdir -p "${TMP2}/context"
echo '[]' > "${TMP2}/context/jira_activity.json"
echo '[]' > "${TMP2}/context/confluence_activity.json"
echo '[]' > "${TMP2}/context/github_activity.json"

bash "${BUILD_CONTEXT}" "2026-04-10" "${TMP2}"
CTX2="$(cat "${TMP2}/context/context.json")"

assert_eq "empty jira_issues_touched=0" "0" "$(printf '%s' "${CTX2}" | jq '.stats.jira_issues_touched')"
assert_eq "empty github_commits=0" "0" "$(printf '%s' "${CTX2}" | jq '.stats.github_commits')"

# ---- Summary ----
printf '\n%d passed, %d failed\n' "${PASS}" "${FAIL}"
[[ "${FAIL}" -eq 0 ]]
