#!/usr/bin/env bash
# Read-only Jira access for the harness-scorecard reader. Sources the jira-cli REST helper and
# performs ONE GET per call, only on this fixed allowlist (anything else exits 2, no request):
#   fields                                        → /field
#   search <jql> <fieldsCsv> <max 1-100> [token]  → /search/jql (token paging)
#   issue <KEY> <fieldsCsv> [--changelog]         → /issue/<KEY>
#   changelog <KEY> <startAt>                     → /issue/<KEY>/changelog
# Output: the JSON body on stdout. Failure: `JIRA_READ_ERROR=<CODE>` on stderr (never the URL,
# never credentials) and exit 3 AUTH, 4 NOT_FOUND, 5 HTTP, 6 NETWORK, 7 RUNTIME.
set -uo pipefail

HARNESS_JIRA_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REST_LIB=${HARNESS_JIRA_REST_LIB:-$HARNESS_JIRA_DIR/../../jira-cli/scripts/lib/jira-rest.sh}

KEY_RE='^[A-Z][A-Z0-9_]+-[0-9]+$'
FIELDS_RE='^[A-Za-z0-9_]+(,[A-Za-z0-9_]+)*$'
TOKEN_RE='^[A-Za-z0-9_=+/.-]+$'

reject() { echo 'JIRA_READ_ERROR=ENDPOINT_NOT_ALLOWED' >&2; exit 2; }
fail() { echo "JIRA_READ_ERROR=$1" >&2; exit "$2"; }
matches() { [[ "$1" =~ $2 ]]; }
uri() { jq -rn --arg v "$1" '$v|@uri'; }

# Validates the call and prints the path + query under /rest/api/3. Exits 2 on anything else.
endpoint() {
  case "${1:-}" in
    fields)
      [[ $# -eq 1 ]] || reject
      printf '/field' ;;
    search)
      [[ $# -eq 4 || $# -eq 5 ]] || reject
      [[ -n "$2" ]] && matches "$3" "$FIELDS_RE" && matches "$4" '^[0-9]+$' || reject
      (( 10#$4 >= 1 && 10#$4 <= 100 )) || reject
      local query="jql=$(uri "$2")&fields=$3&maxResults=$4"
      if [[ $# -eq 5 ]]; then matches "$5" "$TOKEN_RE" || reject; query+="&nextPageToken=$(uri "$5")"; fi
      printf '/search/jql?%s' "$query" ;;
    issue)
      [[ $# -eq 3 || $# -eq 4 ]] || reject
      matches "$2" "$KEY_RE" && matches "$3" "$FIELDS_RE" || reject
      [[ $# -eq 3 || "$4" == --changelog ]] || reject
      printf '/issue/%s?fields=%s%s' "$2" "$3" "$([[ $# -eq 4 ]] && printf '&expand=changelog')" ;;
    changelog)
      [[ $# -eq 3 ]] || reject
      matches "$2" "$KEY_RE" && matches "$3" '^[0-9]+$' || reject
      printf '/issue/%s/changelog?startAt=%s&maxResults=100' "$2" "$3" ;;
    *) reject ;;
  esac
}

classify_failure() {
  local status
  status=$(grep -oE 'returned error: [0-9]+' "$1" | grep -oE '[0-9]+$' | tail -n1)
  case "$status" in
    401 | 403) fail AUTH 3 ;;
    404) fail NOT_FOUND 4 ;;
    '') fail NETWORK 6 ;;
    *) fail HTTP 5 ;;
  esac
}

main() {
  local path
  path=$(endpoint "$@") || exit 2
  # shellcheck source=../../jira-cli/scripts/lib/jira-rest.sh
  source "$REST_LIB" 2>/dev/null || fail RUNTIME 7
  jira_require_runtime 2>/dev/null || fail RUNTIME 7
  local err body
  err=$(mktemp)
  trap 'rm -f "$err"' EXIT
  if body=$(jira_curl_json GET "$(jira_api_base)$path" 2>"$err"); then
    printf '%s' "$body"
    exit 0
  fi
  classify_failure "$err"
}

main "$@"
