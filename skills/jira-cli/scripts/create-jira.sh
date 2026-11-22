#!/usr/bin/env bash
# Create a Jira issue from a REST payload: one POST /rest/api/3/issue with the file as the JSON body. For fields
# jira-cli's `issue create --custom` cannot send (it serializes only string, option, number, project and array
# custom fields; a version field such as a Release must be {"name": ...}).
#
#   bash skills/jira-cli/scripts/create-jira.sh <payload.json>
#
# The payload is Jira's create body: {"fields": {"project": {"key": ...}, "issuetype": {"name": ...}, "summary": ...,
# "description": <ADF>, "customfield_N": ...}} (build the ADF with build-adf.sh). Credentials come from the jira-env
# loader (JIRA_API_TOKEN, JIRA_BASE_URL, JIRA_USER_EMAIL or the jira config login). The token reaches curl on stdin
# (`-K -`), never in its argv, and is never printed.
# Output: the created issue JSON {"id","key","self"}. Exit 0 created; 1 refused or failed (Jira's error body, e.g.
# {"errorMessages":[],"errors":{"customfield_N":"..."}}, on stdout, a one-line reason on stderr).
set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=./lib/jira-rest.sh
source "$SCRIPT_DIR/lib/jira-rest.sh"

fail() {
  echo "create-jira.sh: $*" >&2
  exit 1
}

[[ $# -eq 1 ]] || fail "usage: create-jira.sh <payload.json>"
PAYLOAD=$1
[[ -f "$PAYLOAD" && -r "$PAYLOAD" ]] || fail "not a readable file: $PAYLOAD"
jira_require_runtime || exit 1
jq -e '.fields | type == "object"' "$PAYLOAD" > /dev/null 2>&1 || fail "not a create payload ({\"fields\": {...}}): $PAYLOAD"

rc=0
response=$(jira_curl_credentials | curl -sS --fail-with-body -K - \
  -H 'Accept: application/json' -H 'Content-Type: application/json' \
  -X POST --data-binary "@${PAYLOAD}" "$(jira_api_base)/issue") || rc=$?
if [[ $rc -ne 0 ]]; then
  [[ -z "$response" ]] || printf '%s\n' "$response"
  fail "create failed (curl exit ${rc})"
fi
key=$(printf '%s' "$response" | jq -r '.key // empty' 2> /dev/null || true)
if [[ -z "$key" ]]; then
  printf '%s\n' "$response"
  fail "Jira returned no issue key"
fi
printf '%s\n' "$response"
