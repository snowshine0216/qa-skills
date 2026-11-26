#!/usr/bin/env bash
# skills/jira-cli/tests/transition-jira.sh
# scripts/transition-jira.sh <KEY> <STATUS>: move an issue to a status by the transition whose DESTINATION is that status
# (GET /issue/<KEY>/transitions, then POST the matching id). Workflows whose transitions are named "1".."6" (BCIN
# Features) defeat `jira issue move`, which matches transition names. A FAKE curl records each call; Jira is never reached.
# Run: bash skills/jira-cli/tests/transition-jira.sh

set -uo pipefail

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; PASS=$((PASS + 1)); }
nok() { echo "  [FAIL] $1"; FAIL=$((FAIL + 1)); }
check() { if eval "$2"; then ok "$1"; else nok "$1"; fi; }

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd -P)"
SCRIPT="$REPO_ROOT/skills/jira-cli/scripts/transition-jira.sh"
T="$(mktemp -d)"
T="$(cd "$T" && pwd -P)"
trap 'rm -rf "$T"' EXIT
TOKEN="tok-SENTINEL-4242"
mkdir -p "$T/bin"

cat > "$T/bin/curl" <<'FAKE'
#!/bin/bash
n=$(cat "${FAKE_DIR}/calls.n" 2>/dev/null || echo 0); echo $((n + 1)) > "${FAKE_DIR}/calls.n"
printf '%s\n' "$@" > "${FAKE_DIR}/call$n.argv"
cat > "${FAKE_DIR}/call$n.stdin"
prev=""; for a in "$@"; do [ "$prev" = --data-binary ] && printf '%s' "${a#@}" > "${FAKE_DIR}/call$n.bodyfile" && cat "${a#@}" > "${FAKE_DIR}/call$n.body"; prev="$a"; done
case " $* " in
  *" GET "*)
    printf '{"transitions":[{"id":"11","name":"1","to":{"name":"To Do"}},{"id":"41","name":"4","to":{"name":"Validation In Progress"}}]}' ;;
  *)
    [ "${FAKE_CURL:-ok}" = ok ] || { printf '{"errorMessages":["Transition is not valid"]}'; echo 'curl: (22) 400' >&2; exit 22; } ;;
esac
FAKE
chmod +x "$T/bin/curl"

run_tr() { # run_tr [VAR=value ...] -- <args>
  local envs=()
  while [ "$1" != "--" ]; do envs+=("$1"); shift; done
  shift
  rm -f "$T"/call* "$T/calls.n"
  env -i HOME="$T" PATH="$T/bin:/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin" FAKE_DIR="$T" JIRA_API_TOKEN="$TOKEN" \
    JIRA_BASE_URL=https://example.atlassian.net JIRA_USER_EMAIL=bot@example.com ${envs[@]+"${envs[@]}"} \
    /bin/bash "$SCRIPT" "$@" > "$T/out" 2> "$T/err"
}

echo ""
echo "=== 1. picks the transition by destination status and POSTs its id ==="
run_tr -- ABC-12 "validation in progress"; rc=$?
check "exit 0" "[ $rc -eq 0 ]"
check "GET the issue's transitions first" "grep -qx 'https://example.atlassian.net/rest/api/3/issue/ABC-12/transitions' '$T/call0.argv' && grep -qx GET '$T/call0.argv'"
check "then POST to the same endpoint" "grep -qx POST '$T/call1.argv' && grep -qx 'https://example.atlassian.net/rest/api/3/issue/ABC-12/transitions' '$T/call1.argv'"
check "the body names transition id 41 (status matched case-insensitively)" "[ \"\$(jq -c . '$T/call1.body')\" = '{\"transition\":{\"id\":\"41\"}}' ]"
check "credentials only on stdin" "grep -qF 'user = \"bot@example.com:$TOKEN\"' '$T/call0.stdin' && ! grep -qF '$TOKEN' '$T/call0.argv' '$T/call1.argv'"
check "prints {key, status, transition}" "grep -qF '{\"key\":\"ABC-12\",\"status\":\"Validation In Progress\",\"transition\":\"41\"}' '$T/out'"

echo ""
echo "=== 2. refuses before any POST ==="
run_tr -- ABC-12 "Validated"; rc=$?
check "no transition to that status → exit 1, no POST, the reachable statuses named" "[ $rc -eq 1 ] && [ ! -f '$T/call1.argv' ] && grep -q 'To Do, Validation In Progress' '$T/err'"
run_tr -- abc-12 "To Do"; rc=$?
check "not an issue key → exit 1, curl not called" "[ $rc -eq 1 ] && [ ! -f '$T/call0.argv' ]"
run_tr -- ABC-12; rc=$?
check "no status → exit 1, curl not called" "[ $rc -eq 1 ] && [ ! -f '$T/call0.argv' ]"

echo ""
echo "=== 3. a refused POST is exit 1 with Jira's body, no token ==="
run_tr FAKE_CURL=fail -- ABC-12 "Validation In Progress"; rc=$?
check "exit 1" "[ $rc -eq 1 ]"
check "Jira's error body on stdout" "grep -qF 'Transition is not valid' '$T/out'"
check "no token in output" "! grep -qF '$TOKEN' '$T/out' '$T/err'"

echo ""
echo "Results: $PASS passed, $FAIL failed"
[[ $FAIL -eq 0 ]] && exit 0 || exit 1
