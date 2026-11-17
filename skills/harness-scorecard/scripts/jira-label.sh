#!/usr/bin/env bash
# The harness-scorecard's ONLY Jira write (SPEC-stage-3 §4). jira-read.sh stays read-only; this
# script exists so the one write the scorecard needs is isolated, fixed and auditable: when the
# owner confirms an escape, the issue gets the `ai-missed` label so Jira agrees with the ledger.
# Exactly one call is allowed (anything else exits 2 and sends no request):
#   add-ai-missed <KEY>   → PUT /issue/<KEY>, adding the hard-coded label `ai-missed`
# There is no label argument, no other verb, field or method.
# Output: {"ok":true,"key":"<KEY>","label":"ai-missed"} on stdout. Failure: `JIRA_LABEL_ERROR=<CODE>`
# on stderr (never the URL, never credentials) and exit 3 AUTH, 4 NOT_FOUND, 5 HTTP, 6 NETWORK,
# 7 RUNTIME.
set -uo pipefail

HARNESS_JIRA_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REST_LIB=${HARNESS_JIRA_REST_LIB:-$HARNESS_JIRA_DIR/../../jira-cli/scripts/lib/jira-rest.sh}

KEY_RE='^[A-Z][A-Z0-9_]+-[0-9]+$'
LABEL_BODY='{"update":{"labels":[{"add":"ai-missed"}]}}'

reject() { echo 'JIRA_LABEL_ERROR=ENDPOINT_NOT_ALLOWED' >&2; exit 2; }
fail() { echo "JIRA_LABEL_ERROR=$1" >&2; exit "$2"; }

# Validates the call and prints the issue key. Exits 2 on anything else.
issue_key() {
  [[ $# -eq 2 && "$1" == add-ai-missed && "$2" =~ $KEY_RE ]] || reject
  printf '%s' "$2"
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
  local key
  key=$(issue_key "$@") || exit 2
  # shellcheck source=../../jira-cli/scripts/lib/jira-rest.sh
  source "$REST_LIB" 2>/dev/null || fail RUNTIME 7
  jira_require_runtime 2>/dev/null || fail RUNTIME 7
  local err data
  err=$(mktemp) || fail RUNTIME 7
  data=$(mktemp) || { rm -f "$err"; fail RUNTIME 7; }
  trap 'rm -f "$err" "$data"' EXIT
  printf '%s' "$LABEL_BODY" > "$data"
  if jira_curl_json PUT "$(jira_api_base)/issue/$key" "$data" >/dev/null 2>"$err"; then
    printf '{"ok":true,"key":"%s","label":"ai-missed"}' "$key"
    exit 0
  fi
  classify_failure "$err"
}

main "$@"
