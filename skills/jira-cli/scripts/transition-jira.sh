#!/usr/bin/env bash
# Move a Jira issue to a status by the transition whose destination is that status: GET /issue/<key>/transitions, then
# POST the matching id. Use it from scripts instead of `jira issue move`, which matches transition NAMES and so fails on
# workflows whose transitions are named "1".."6" (StrategyAgile Features).
#
#   bash skills/jira-cli/scripts/transition-jira.sh <ISSUE-KEY> <STATUS>
#
# The status is matched case-insensitively. Credentials come from the jira-env loader; the token reaches curl on stdin
# (`-K -`), never in its argv, and is never printed.
# Output: {"key":…,"status":<destination as Jira names it>,"transition":<id>}. Exit 0 moved; 1 refused or failed
# (no transition to that status names the reachable ones on stderr; Jira's error body on stdout).
set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=./lib/jira-rest.sh
source "$SCRIPT_DIR/lib/jira-rest.sh"

fail() {
  echo "transition-jira.sh: $*" >&2
  exit 1
}

[[ $# -eq 2 && -n "$2" ]] || fail "usage: transition-jira.sh <ISSUE-KEY> <STATUS>"
KEY=$1
STATUS=$2
[[ "$KEY" =~ ^[A-Z][A-Z0-9_]+-[0-9]+$ ]] || fail "not an issue key: $KEY"
jira_require_runtime || exit 1
URL="$(jira_api_base)/issue/${KEY}/transitions"

listing=$(jira_curl_credentials | curl -sS --fail-with-body -K - -H 'Accept: application/json' -X GET "$URL") \
  || fail "reading the transitions of ${KEY} failed"
match=$(printf '%s' "$listing" | jq -c --arg s "$STATUS" \
  'first(.transitions[] | select((.to.name | ascii_downcase) == ($s | ascii_downcase)) | {id, to: .to.name}) // empty')
if [[ -z "$match" ]]; then
  reachable=$(printf '%s' "$listing" | jq -r '[.transitions[].to.name] | join(", ")')
  fail "${KEY} has no transition to \"${STATUS}\"; reachable: ${reachable:-none}"
fi
id=$(printf '%s' "$match" | jq -r .id)
to=$(printf '%s' "$match" | jq -r .to)

BODY=$(mktemp)
trap 'rm -f "$BODY"' EXIT
jq -cn --arg id "$id" '{transition: {id: $id}}' > "$BODY"
rc=0
response=$(jira_curl_credentials | curl -sS --fail-with-body -K - \
  -H 'Accept: application/json' -H 'Content-Type: application/json' \
  -X POST --data-binary "@${BODY}" "$URL") || rc=$?
if [[ $rc -ne 0 ]]; then
  [[ -z "$response" ]] || printf '%s\n' "$response"
  fail "moving ${KEY} to ${to} failed (curl exit ${rc})"
fi
jq -cn --arg key "$KEY" --arg status "$to" --arg id "$id" '{key: $key, status: $status, transition: $id}'
