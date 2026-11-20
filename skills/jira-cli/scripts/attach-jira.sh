#!/usr/bin/env bash
# Attach local files to a Jira issue: one REST upload, POST /rest/api/3/issue/<key>/attachments with
# X-Atlassian-Token: no-check (jira-cli itself has no attachment command).
#
#   bash skills/jira-cli/scripts/attach-jira.sh <ISSUE-KEY> <file>...
#
# Credentials come from the jira-env loader (JIRA_API_TOKEN, JIRA_BASE_URL, JIRA_USER_EMAIL or the jira
# config login). The token reaches curl on stdin (`-K -`), never in its argv, and is never printed.
# Output: {"key":"<ISSUE-KEY>","attached":["<file name>",...]}. Exit 0 uploaded, 1 refused or failed.
set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=./lib/jira-rest.sh
source "$SCRIPT_DIR/lib/jira-rest.sh"

fail() {
  echo "attach-jira.sh: $*" >&2
  exit 1
}

[[ $# -ge 2 ]] || fail "usage: attach-jira.sh <ISSUE-KEY> <file>..."
KEY=$1
shift
[[ "$KEY" =~ ^[A-Z][A-Z0-9_]+-[0-9]+$ ]] || fail "not an issue key: $KEY"
for file in "$@"; do
  [[ -f "$file" && -r "$file" ]] || fail "not a readable file: $file"
  [[ "$file" != *'"'* && "$file" != *$'\n'* ]] || fail "unsupported characters in the file path: $file"
done
jira_require_runtime || exit 1

FORMS=()
NAMES=()
for file in "$@"; do
  FORMS+=(-F "file=@\"$file\"")
  NAMES+=("$(basename "$file")")
done

credentials() {
  local user="$(jira_user_email):${JIRA_API_TOKEN}"
  user=${user//\\/\\\\}
  printf 'user = "%s"\n' "${user//\"/\\\"}"
}

if ! credentials | curl -sS --fail -K - \
  -H 'Accept: application/json' -H 'X-Atlassian-Token: no-check' \
  -X POST "${FORMS[@]}" "$(jira_api_base)/issue/${KEY}/attachments" > /dev/null; then
  fail "upload to ${KEY} failed"
fi
jq -cn --arg key "$KEY" '{key: $key, attached: $ARGS.positional}' --args "${NAMES[@]}"
