#!/usr/bin/env bash
# skills/jira-cli/tests/attach-jira.sh
# scripts/attach-jira.sh <ISSUE-KEY> <file>...: one REST upload (POST /rest/api/3/issue/<key>/attachments,
# X-Atlassian-Token: no-check). A FAKE curl first on PATH records its argv and stdin; Jira is never reached.
# The token must never appear in curl's argv (it goes through `-K -` on stdin) nor in any output.
# Run: bash skills/jira-cli/tests/attach-jira.sh

set -uo pipefail

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; PASS=$((PASS + 1)); }
nok() { echo "  [FAIL] $1"; FAIL=$((FAIL + 1)); }
check() { if eval "$2"; then ok "$1"; else nok "$1"; fi; }

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd -P)"
SCRIPT="$REPO_ROOT/skills/jira-cli/scripts/attach-jira.sh"
T="$(mktemp -d)"
T="$(cd "$T" && pwd -P)"
trap 'rm -rf "$T"' EXIT
TOKEN="tok-SENTINEL-4242"
mkdir -p "$T/bin" "$T/files"
printf 'png-1' > "$T/files/attempt-1.png"
printf 'png-2' > "$T/files/attempt-2.png"

cat > "$T/bin/curl" <<'FAKE'
#!/bin/bash
printf '%s\n' "$@" > "${FAKE_DIR}/curl.argv"
cat > "${FAKE_DIR}/curl.stdin"
if [ "${FAKE_CURL:-ok}" = fail ]; then echo 'curl: (22) The requested URL returned error: 403' >&2; exit 22; fi
printf '[{"id":"1","filename":"attempt-1.png"},{"id":"2","filename":"attempt-2.png"}]'
FAKE
chmod +x "$T/bin/curl"

run_attach() { # run_attach [VAR=value ...] -- <args>
  local envs=()
  while [ "$1" != "--" ]; do envs+=("$1"); shift; done
  shift
  rm -f "$T/curl.argv" "$T/curl.stdin"
  env -i HOME="$T" PATH="$T/bin:/usr/bin:/bin" FAKE_DIR="$T" JIRA_API_TOKEN="$TOKEN" \
    JIRA_BASE_URL=https://example.atlassian.net JIRA_USER_EMAIL=bot@example.com ${envs[@]+"${envs[@]}"} \
    /bin/bash "$SCRIPT" "$@" > "$T/out" 2> "$T/err"
}

echo ""
echo "=== 1. uploads every file in one request; the token only on curl's stdin ==="
run_attach -- ABC-12 "$T/files/attempt-1.png" "$T/files/attempt-2.png"; rc=$?
check "exit 0" "[ $rc -eq 0 ]"
check "POST to /rest/api/3/issue/ABC-12/attachments" "grep -qx 'https://example.atlassian.net/rest/api/3/issue/ABC-12/attachments' '$T/curl.argv' && grep -qx POST '$T/curl.argv'"
check "X-Atlassian-Token: no-check" "grep -qx 'X-Atlassian-Token: no-check' '$T/curl.argv'"
check "one -F file=@ per file" "[ \$(grep -c '^file=@' '$T/curl.argv') -eq 2 ] && grep -qF 'file=@\"$T/files/attempt-1.png\"' '$T/curl.argv'"
check "credentials read from stdin (-K -)" "grep -qx -- '-K' '$T/curl.argv' && grep -qF 'user = \"bot@example.com:$TOKEN\"' '$T/curl.stdin'"
check "the token is not in curl's argv" "! grep -qF '$TOKEN' '$T/curl.argv'"
check "prints { key, attached } and no token" "grep -qF '\"key\":\"ABC-12\"' '$T/out' && grep -qF '\"attempt-2.png\"' '$T/out' && ! grep -qF '$TOKEN' '$T/out' '$T/err'"

echo ""
echo "=== 2. refuses before any upload ==="
run_attach -- "abc-12" "$T/files/attempt-1.png"; rc=$?
check "a malformed key → exit 1, curl not called" "[ $rc -eq 1 ] && [ ! -f '$T/curl.argv' ]"
run_attach -- ABC-12; rc=$?
check "no file → exit 1, curl not called" "[ $rc -eq 1 ] && [ ! -f '$T/curl.argv' ]"
run_attach -- ABC-12 "$T/files/missing.png"; rc=$?
check "a missing file → exit 1, curl not called" "[ $rc -eq 1 ] && [ ! -f '$T/curl.argv' ] && grep -q 'missing.png' '$T/err'"
run_attach JIRA_USER_EMAIL= -- ABC-12 "$T/files/attempt-1.png"; rc=$?
check "no login → exit 1, curl not called" "[ $rc -eq 1 ] && [ ! -f '$T/curl.argv' ]"

echo ""
echo "=== 3. a failed upload is exit 1 and still prints no token ==="
run_attach FAKE_CURL=fail -- ABC-12 "$T/files/attempt-1.png"; rc=$?
check "exit 1" "[ $rc -eq 1 ]"
check "no token in stdout or stderr" "! grep -qF '$TOKEN' '$T/out' '$T/err'"

echo ""
echo "Results: $PASS passed, $FAIL failed"
[[ $FAIL -eq 0 ]] && exit 0 || exit 1
