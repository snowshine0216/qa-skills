#!/usr/bin/env bash
# Add one comment to a Jira issue from a REST payload: POST /rest/api/3/issue/<key>/comment with the file as the JSON
# body. Use it when the comment needs ADF (mentions): `jira issue comment add` is plain text only.
#
#   bash skills/jira-cli/scripts/comment-jira.sh <ISSUE-KEY> <payload.json>
#
# The payload is Jira's comment body: {"body": <ADF doc>} (lib/jira/adf.mjs builds the doc). Credentials come from the
# jira-env loader (JIRA_API_TOKEN, JIRA_BASE_URL, JIRA_USER_EMAIL or the jira config login). The token reaches curl
# on stdin (`-K -`), never in its argv, and is never printed.
# Output: {"key":"<ISSUE-KEY>","id":"<comment id>"}. Exit 0 posted; 1 refused or failed (Jira's error body on stdout,
# a one-line reason on stderr).
set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=./lib/jira-rest.sh
source "$SCRIPT_DIR/lib/jira-rest.sh"

fail() {
  echo "comment-jira.sh: $*" >&2
  exit 1
}

[[ $# -eq 2 ]] || fail "usage: comment-jira.sh <ISSUE-KEY> <payload.json>"
KEY=$1
PAYLOAD=$2
[[ "$KEY" =~ ^[A-Z][A-Z0-9_]+-[0-9]+$ ]] || fail "not an issue key: $KEY"
[[ -f "$PAYLOAD" && -r "$PAYLOAD" ]] || fail "not a readable file: $PAYLOAD"
jira_require_runtime || exit 1
jq -e '.body | type == "object"' "$PAYLOAD" > /dev/null 2>&1 || fail "not a comment payload ({\"body\": {...}}): $PAYLOAD"

rc=0
response=$(jira_curl_credentials | curl -sS --fail-with-body -K - \
  -H 'Accept: application/json' -H 'Content-Type: application/json' \
  -X POST --data-binary "@${PAYLOAD}" "$(jira_api_base)/issue/${KEY}/comment") || rc=$?
if [[ $rc -ne 0 ]]; then
  [[ -z "$response" ]] || printf '%s\n' "$response"
  fail "comment on ${KEY} failed (curl exit ${rc})"
fi
id=$(printf '%s' "$response" | jq -r '.id // empty' 2> /dev/null || true)
[[ -n "$id" ]] || { printf '%s\n' "$response"; fail "Jira returned no comment id"; }
jq -cn --arg key "$KEY" --arg id "$id" '{key: $key, id: $id}'
