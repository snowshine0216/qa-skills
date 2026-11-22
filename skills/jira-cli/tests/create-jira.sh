#!/usr/bin/env bash
# skills/jira-cli/tests/create-jira.sh
# scripts/create-jira.sh <payload.json>: one REST create (POST /rest/api/3/issue with the payload file as the body).
# A FAKE curl first on PATH records its argv, stdin and the body it was given; Jira is never reached.
# The token must never appear in curl's argv (it goes through `-K -` on stdin) nor in any output.
# Run: bash skills/jira-cli/tests/create-jira.sh

set -uo pipefail

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; PASS=$((PASS + 1)); }
nok() { echo "  [FAIL] $1"; FAIL=$((FAIL + 1)); }
check() { if eval "$2"; then ok "$1"; else nok "$1"; fi; }

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd -P)"
SCRIPT="$REPO_ROOT/skills/jira-cli/scripts/create-jira.sh"
T="$(mktemp -d)"
T="$(cd "$T" && pwd -P)"
trap 'rm -rf "$T"' EXIT
TOKEN="tok-SENTINEL-4242"
mkdir -p "$T/bin"
printf '{"fields":{"project":{"key":"ABC"},"summary":"S","customfield_10422":{"name":"26.12"}}}' > "$T/payload.json"
printf '{"summary":"no fields"}' > "$T/bare.json"
printf 'not json' > "$T/broken.json"

cat > "$T/bin/curl" <<'FAKE'
#!/bin/bash
printf '%s\n' "$@" > "${FAKE_DIR}/curl.argv"
cat > "${FAKE_DIR}/curl.stdin"
prev=""; for a in "$@"; do [ "$prev" = --data-binary ] && cat "${a#@}" > "${FAKE_DIR}/curl.body"; prev="$a"; done
case "${FAKE_CURL:-ok}" in
  ok) printf '{"id":"10001","key":"ABC-12","self":"https://example.atlassian.net/rest/api/3/issue/10001"}' ;;
  nokey) printf '{"id":"10001"}' ;;
  *) printf '{"errorMessages":[],"errors":{"customfield_10422":"The Release value must be an object"}}'
     echo 'curl: (22) The requested URL returned error: 400' >&2; exit 22 ;;
esac
FAKE
chmod +x "$T/bin/curl"

run_create() { # run_create [VAR=value ...] -- <args>
  local envs=()
  while [ "$1" != "--" ]; do envs+=("$1"); shift; done
  shift
  rm -f "$T/curl.argv" "$T/curl.stdin" "$T/curl.body"
  env -i HOME="$T" PATH="$T/bin:/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin" FAKE_DIR="$T" JIRA_API_TOKEN="$TOKEN" \
    JIRA_BASE_URL=https://example.atlassian.net JIRA_USER_EMAIL=bot@example.com ${envs[@]+"${envs[@]}"} \
    /bin/bash "$SCRIPT" "$@" > "$T/out" 2> "$T/err"
}

echo ""
echo "=== 1. POSTs the payload file as JSON; the token only on curl's stdin ==="
run_create -- "$T/payload.json"; rc=$?
check "exit 0" "[ $rc -eq 0 ]"
check "POST to /rest/api/3/issue" "grep -qx 'https://example.atlassian.net/rest/api/3/issue' '$T/curl.argv' && grep -qx POST '$T/curl.argv'"
check "Content-Type: application/json" "grep -qx 'Content-Type: application/json' '$T/curl.argv'"
check "the body is the payload file, unchanged" "cmp -s '$T/payload.json' '$T/curl.body'"
check "fails with Jira's body (--fail-with-body)" "grep -qx -- '--fail-with-body' '$T/curl.argv'"
check "credentials read from stdin (-K -)" "grep -qx -- '-K' '$T/curl.argv' && grep -qF 'user = \"bot@example.com:$TOKEN\"' '$T/curl.stdin'"
check "the token is not in curl's argv" "! grep -qF '$TOKEN' '$T/curl.argv'"
check "prints the created issue JSON and no token" "grep -qF '\"key\":\"ABC-12\"' '$T/out' && ! grep -qF '$TOKEN' '$T/out' '$T/err'"

echo ""
echo "=== 2. refuses before any request ==="
run_create -- ; rc=$?
check "no payload → exit 1, curl not called" "[ $rc -eq 1 ] && [ ! -f '$T/curl.argv' ]"
run_create -- "$T/missing.json"; rc=$?
check "a missing file → exit 1, curl not called, named" "[ $rc -eq 1 ] && [ ! -f '$T/curl.argv' ] && grep -q 'missing.json' '$T/err'"
run_create -- "$T/broken.json"; rc=$?
check "not JSON → exit 1, curl not called" "[ $rc -eq 1 ] && [ ! -f '$T/curl.argv' ]"
run_create -- "$T/bare.json"; rc=$?
check "no fields object → exit 1, curl not called" "[ $rc -eq 1 ] && [ ! -f '$T/curl.argv' ]"
run_create JIRA_USER_EMAIL= -- "$T/payload.json"; rc=$?
check "no login → exit 1, curl not called" "[ $rc -eq 1 ] && [ ! -f '$T/curl.argv' ]"

echo ""
echo "=== 3. a refused create is exit 1 with Jira's error body on stdout, no token ==="
run_create FAKE_CURL=fail -- "$T/payload.json"; rc=$?
check "exit 1" "[ $rc -eq 1 ]"
check "Jira's error body on stdout" "grep -qF '\"customfield_10422\":\"The Release value must be an object\"' '$T/out'"
check "a one-line reason on stderr" "grep -q '^create-jira.sh: create failed' '$T/err'"
check "no token in stdout or stderr" "! grep -qF '$TOKEN' '$T/out' '$T/err'"
run_create FAKE_CURL=nokey -- "$T/payload.json"; rc=$?
check "a response without a key → exit 1" "[ $rc -eq 1 ] && grep -q 'no issue key' '$T/err'"

echo ""
echo "Results: $PASS passed, $FAIL failed"
[[ $FAIL -eq 0 ]] && exit 0 || exit 1
