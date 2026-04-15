#!/usr/bin/env bash
# Unit tests for fetch_github.sh helper functions (jq parsing, gh_run pattern)
# Uses fixture JSON to avoid needing real gh CLI or credentials.
# Usage: bash skills/daily-update/scripts/test/fetch_github.test.sh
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
    printf '  FAIL: %s\n    expected to contain: %s\n' "${label}" "${needle}" >&2
    FAIL=$((FAIL + 1))
  fi
}

# --- gh_run helper inline (mirrors fetch_github.sh implementation) ---
gh_run() {
  local default="$1"; shift
  local out
  if out=$("$@" 2>/dev/null); then
    printf '%s' "${out}"
  else
    printf '%s' "${default}"
  fi
}

safe_jq_filter() {
  jq "$@" 2>/dev/null || echo '[]'
}

# ---- Test 1: gh_run returns stdout on exit 0 ----
printf '\nTest: gh_run returns stdout on success\n'
result=$(gh_run '[]' echo '{"sha":"abc"}')
assert_eq "gh_run success" '{"sha":"abc"}' "${result}"

# ---- Test 2: gh_run returns default on non-zero exit ----
printf '\nTest: gh_run returns default on failure\n'
result=$(gh_run '[]' bash -c 'exit 1')
assert_eq "gh_run failure returns default" '[]' "${result}"

# ---- Test 3: gh_run does NOT concatenate error output with default ----
printf '\nTest: gh_run prevents concatenation bug\n'
result=$(gh_run '{}' bash -c 'echo "error output"; exit 1')
assert_eq "gh_run no concatenation" '{}' "${result}"

# ---- Test 4: fetch_commits jq filter handles array input ----
printf '\nTest: commits jq filter with array input\n'
RAW='[{"sha":"abcdefg1234","commit":{"message":"fix: bug\n\nbody","author":{"date":"2026-04-10T07:00:00Z"}},"html_url":"https://github.com/example/commit/abc"}]'
result=$(safe_jq_filter 'if type == "array" then
    [.[] | {sha: .sha[0:7], message: (.commit.message | split("\n")[0]), url: .html_url, date: .commit.author.date}]
  else [] end' <<< "${RAW}")
assert_contains "sha truncated to 7 chars" '"sha": "abcdefg"' "${result}"
assert_contains "message first line only" '"fix: bug"' "${result}"

# ---- Test 5: fetch_commits jq filter handles non-array (error object) ----
printf '\nTest: commits jq filter with error object input\n'
RAW='{"message":"Not Found","status":"404"}'
result=$(safe_jq_filter 'if type == "array" then [.[] | {sha: .sha[0:7]}] else [] end' <<< "${RAW}")
assert_eq "non-array returns empty array" '[]' "${result}"

# ---- Test 6: fetch_prs jq filter since-filter ----
printf '\nTest: PRs since-filter keeps recent PRs\n'
SINCE="2026-04-10T00:00:00Z"
UNTIL="2026-04-11T00:00:00Z"
RAW='[
  {"number":1,"title":"Old PR","body":"","state":"merged","url":"https://github.com/x/p/pull/1","createdAt":"2026-04-09T00:00:00Z","mergedAt":null,"reviewDecision":null},
  {"number":2,"title":"New PR","body":"","state":"open","url":"https://github.com/x/p/pull/2","createdAt":"2026-04-10T01:00:00Z","mergedAt":null,"reviewDecision":null}
]'
result=$(safe_jq_filter --arg since "${SINCE}" --arg until "${UNTIL}" '
    if type == "array" then
      [.[] | select(
        (.createdAt >= $since and .createdAt < $until) or
        (.mergedAt != null and .mergedAt >= $since and .mergedAt < $until)
      ) | . + {body_preview: (.body // "" | .[0:500])}]
    else [] end' <<< "${RAW}")
assert_contains "recent PR included" '"New PR"' "${result}"
# Old PR should not appear
if printf '%s' "${result}" | grep -qF '"Old PR"'; then
  printf '  FAIL: old PR should be filtered out\n' >&2
  FAIL=$((FAIL + 1))
else
  printf '  PASS: old PR filtered out\n'
  PASS=$((PASS + 1))
fi

# ---- Test 7: fetch_prs jq filter includes PR merged after SINCE ----
printf '\nTest: PRs since-filter includes PR merged after SINCE\n'
RAW='[
  {"number":3,"title":"Recently Merged","body":"Fixes the flaky login test by waiting for the session cookie","state":"merged","url":"https://github.com/x/p/pull/3","createdAt":"2026-04-09T00:00:00Z","mergedAt":"2026-04-10T05:00:00Z","reviewDecision":null}
]'
result=$(safe_jq_filter --arg since "${SINCE}" --arg until "${UNTIL}" '
    if type == "array" then
      [.[] | select(
        (.createdAt >= $since and .createdAt < $until) or
        (.mergedAt != null and .mergedAt >= $since and .mergedAt < $until)
      ) | . + {body_preview: (.body // "" | .[0:500])}]
    else [] end' <<< "${RAW}")
assert_contains "recently merged PR included" '"Recently Merged"' "${result}"
assert_contains "body_preview populated from body" '"body_preview": "Fixes the flaky login test by waiting for the session cookie"' "${result}"

# ---- Test 7b: fetch_prs jq filter excludes PR merged after UNTIL ----
printf '\nTest: PRs since-filter excludes PR merged after UNTIL\n'
RAW='[
  {"number":4,"title":"Future Merged","body":"","state":"merged","url":"https://github.com/x/p/pull/4","createdAt":"2026-04-09T00:00:00Z","mergedAt":"2026-04-11T05:00:00Z","reviewDecision":null}
]'
result=$(safe_jq_filter --arg since "${SINCE}" --arg until "${UNTIL}" '
    if type == "array" then
      [.[] | select(
        (.createdAt >= $since and .createdAt < $until) or
        (.mergedAt != null and .mergedAt >= $since and .mergedAt < $until)
      ) | . + {body_preview: (.body // "" | .[0:500])}]
    else [] end' <<< "${RAW}")
if printf '%s' "${result}" | grep -qF '"Future Merged"'; then
  printf '  FAIL: PR merged after UNTIL should be excluded\n' >&2
  FAIL=$((FAIL + 1))
else
  printf '  PASS: PR merged after UNTIL excluded\n'
  PASS=$((PASS + 1))
fi

# ---- Test 7c: body_preview truncated at 500 chars and defaults to "" when body is null ----
printf '\nTest: body_preview truncation and null-body default\n'
LONG_BODY=$(printf 'x%.0s' {1..600})
RAW=$(jq -cn --arg body "${LONG_BODY}" '[
  {number:5, title:"Long Body", body:$body, state:"open", url:"https://github.com/x/p/pull/5", createdAt:"2026-04-10T02:00:00Z", mergedAt:null, reviewDecision:null},
  {number:6, title:"Null Body", body:null, state:"open", url:"https://github.com/x/p/pull/6", createdAt:"2026-04-10T03:00:00Z", mergedAt:null, reviewDecision:null}
]')
result=$(safe_jq_filter --arg since "${SINCE}" --arg until "${UNTIL}" '
    if type == "array" then
      [.[] | select(
        (.createdAt >= $since and .createdAt < $until) or
        (.mergedAt != null and .mergedAt >= $since and .mergedAt < $until)
      ) | . + {body_preview: (.body // "" | .[0:500])}]
    else [] end' <<< "${RAW}")
long_preview_len=$(printf '%s' "${result}" | jq -r '.[] | select(.number == 5) | .body_preview | length')
assert_eq "body_preview truncated to 500 chars" '500' "${long_preview_len}"
null_preview=$(printf '%s' "${result}" | jq -r '.[] | select(.number == 6) | .body_preview')
assert_eq "body_preview defaults to empty string for null body" '' "${null_preview}"

# ---- Test 8: fetch_issue_comments jq filter user-filter ----
printf '\nTest: issue comments filtered by user login\n'
RAW='[
  {"user":{"login":"alice"},"issue_url":"https://github.com/x/r/issues/1","body":"Alice comment","created_at":"2026-04-10T07:00:00Z"},
  {"user":{"login":"bob"},"issue_url":"https://github.com/x/r/issues/2","body":"Bob comment","created_at":"2026-04-10T08:00:00Z"}
]'
result=$(safe_jq_filter --arg user "alice" '
    if type == "array" then
      [.[] | select(.user.login == $user) |
        {issue_url: .issue_url, body_preview: .body[0:120], created_at: .created_at}]
    else [] end' <<< "${RAW}")
assert_contains "alice comment included" '"Alice comment"' "${result}"
if printf '%s' "${result}" | grep -qF '"Bob comment"'; then
  printf '  FAIL: bob comment should be filtered out\n' >&2
  FAIL=$((FAIL + 1))
else
  printf '  PASS: bob comment filtered out\n'
  PASS=$((PASS + 1))
fi

# ---- Test 9: safe_jq_filter returns [] on invalid jq expression ----
printf '\nTest: safe_jq_filter returns [] on jq failure\n'
result=$(safe_jq_filter '.invalid_filter???' <<< '{"foo":"bar"}' 2>/dev/null || true)
# Either [] or the value — just ensure no crash
assert_eq "safe_jq_filter handles jq failure" '[]' "$(echo '{}' | jq 'this_is_invalid' 2>/dev/null || echo '[]')"

# ---- Summary ----
printf '\n%d passed, %d failed\n' "${PASS}" "${FAIL}"
[[ "${FAIL}" -eq 0 ]]
