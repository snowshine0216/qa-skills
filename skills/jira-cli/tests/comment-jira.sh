#!/usr/bin/env bash
# skills/jira-cli/tests/comment-jira.sh
# scripts/comment-jira.sh <KEY> <payload.json>: one REST comment (POST /rest/api/3/issue/<KEY>/comment, the payload
# file {"body": <ADF doc>} as the body). A FAKE curl first on PATH records argv, stdin and body; Jira is never reached.
# Run: bash skills/jira-cli/tests/comment-jira.sh

set -uo pipefail

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; PASS=$((PASS + 1)); }
nok() { echo "  [FAIL] $1"; FAIL=$((FAIL + 1)); }
check() { if eval "$2"; then ok "$1"; else nok "$1"; fi; }

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd -P)"
SCRIPT="$REPO_ROOT/skills/jira-cli/scripts/comment-jira.sh"
T="$(mktemp -d)"
T="$(cd "$T" && pwd -P)"
trap 'rm -rf "$T"' EXIT
TOKEN="tok-SENTINEL-4242"
mkdir -p "$T/bin"
printf '{"body":{"version":1,"type":"doc","content":[]}}' > "$T/payload.json"
printf '{"text":"no body"}' > "$T/bare.json"

cat > "$T/bin/curl" <<'FAKE'
#!/bin/bash
printf '%s\n' "$@" > "${FAKE_DIR}/curl.argv"
cat > "${FAKE_DIR}/curl.stdin"
prev=""; for a in "$@"; do [ "$prev" = --data-binary ] && cat "${a#@}" > "${FAKE_DIR}/curl.body"; prev="$a"; done
case "${FAKE_CURL:-ok}" in
  ok) printf '{"id":"20001","self":"https://example.atlassian.net/rest/api/3/issue/10001/comment/20001"}' ;;
  *) printf '{"errorMessages":["Issue does not exist"],"errors":{}}'
     echo 'curl: (22) The requested URL returned error: 404' >&2; exit 22 ;;
esac
FAKE
chmod +x "$T/bin/curl"

run_comment() { # run_comment [VAR=value ...] -- <args>
  local envs=()
  while [ "$1" != "--" ]; do envs+=("$1"); shift; done
  shift
  rm -f "$T/curl.argv" "$T/curl.stdin" "$T/curl.body"
  env -i HOME="$T" PATH="$T/bin:/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin" FAKE_DIR="$T" JIRA_API_TOKEN="$TOKEN" \
    JIRA_BASE_URL=https://example.atlassian.net JIRA_USER_EMAIL=bot@example.com ${envs[@]+"${envs[@]}"} \
    /bin/bash "$SCRIPT" "$@" > "$T/out" 2> "$T/err"
}

echo ""
echo "=== 1. POSTs the payload file to the issue's comment endpoint; the token only on curl's stdin ==="
run_comment -- ABC-12 "$T/payload.json"; rc=$?
check "exit 0" "[ $rc -eq 0 ]"
check "POST to /rest/api/3/issue/ABC-12/comment" "grep -qx 'https://example.atlassian.net/rest/api/3/issue/ABC-12/comment' '$T/curl.argv' && grep -qx POST '$T/curl.argv'"
check "the body is the payload file, unchanged" "cmp -s '$T/payload.json' '$T/curl.body'"
check "credentials read from stdin (-K -)" "grep -qx -- '-K' '$T/curl.argv' && grep -qF 'user = \"bot@example.com:$TOKEN\"' '$T/curl.stdin'"
check "the token is not in curl's argv" "! grep -qF '$TOKEN' '$T/curl.argv'"
check "prints {key, id} and no token" "grep -qF '{\"key\":\"ABC-12\",\"id\":\"20001\"}' '$T/out' && ! grep -qF '$TOKEN' '$T/out' '$T/err'"

echo ""
echo "=== 2. refuses before any request ==="
run_comment -- ; rc=$?
check "no args → exit 1, curl not called" "[ $rc -eq 1 ] && [ ! -f '$T/curl.argv' ]"
run_comment -- abc-12 "$T/payload.json"; rc=$?
check "not an issue key → exit 1, curl not called" "[ $rc -eq 1 ] && [ ! -f '$T/curl.argv' ]"
run_comment -- ABC-12 "$T/missing.json"; rc=$?
check "a missing file → exit 1, curl not called" "[ $rc -eq 1 ] && [ ! -f '$T/curl.argv' ]"
run_comment -- ABC-12 "$T/bare.json"; rc=$?
check "no body object → exit 1, curl not called" "[ $rc -eq 1 ] && [ ! -f '$T/curl.argv' ]"

echo ""
echo "=== 3. a refused comment is exit 1 with Jira's error body, no token ==="
run_comment FAKE_CURL=fail -- ABC-12 "$T/payload.json"; rc=$?
check "exit 1" "[ $rc -eq 1 ]"
check "Jira's error body on stdout" "grep -qF 'Issue does not exist' '$T/out'"
check "a one-line reason on stderr" "grep -q '^comment-jira.sh: comment on ABC-12 failed' '$T/err'"
check "no token in stdout or stderr" "! grep -qF '$TOKEN' '$T/out' '$T/err'"

echo ""
echo "Results: $PASS passed, $FAIL failed"
[[ $FAIL -eq 0 ]] && exit 0 || exit 1
