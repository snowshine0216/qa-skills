#!/usr/bin/env bash
# Test double for scripts/jira-read.sh. Serves recorded, sanitized fixtures from its own folder
# (tests copy it next to the fixtures of one scenario). Never touches the network.
#   <name>.json  → printed on stdout, exit 0
#   <name>.exit  → its number is the exit code (3 AUTH, 4 NOT_FOUND, 5 HTTP, 6 NETWORK, 7 RUNTIME)
#   <name>.raw   → printed verbatim (malformed responses)
# Every call is appended to calls.log so a test can count calls.
set -uo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
printf '%s\n' "$*" >> "$HERE/calls.log"

search_route() {
  case "$1" in
    *'labels in (ai-discovered, ai-filed)'*) printf 'search-claim' ;;
    *'labels in'*) printf 'search-ai' ;;
    *'currentUser()'* | *'cf['*' in ('*) printf 'search-owned' ;;
    *'parent in'* | *'key in'*) printf 'search-linked' ;;
    *'project = '*) printf 'search-project-%s' "$(sed -E 's/.*project = "([A-Z0-9_]+)".*/\1/' <<<"$1")" ;;
    *) printf 'search-other' ;;
  esac
}

case "${1:-}" in
  fields) NAME=fields ;;
  search) NAME="$(search_route "${2:-}")-p${5:-0}" ;;
  issue) NAME="issue-${2:-}" ;;
  changelog) NAME="changelog-${2:-}-${3:-0}" ;;
  *) echo 'JIRA_READ_ERROR=ENDPOINT_NOT_ALLOWED' >&2; exit 2 ;;
esac

# The claim-text search falls back to the AI-label pages when a test gives it no fixture.
if [[ "$NAME" == search-claim-* && ! -e "$HERE/$NAME.json" && ! -e "$HERE/$NAME.exit" && ! -e "$HERE/$NAME.raw" ]]; then
  NAME="search-ai-${NAME#search-claim-}"
fi
if [[ -f "$HERE/$NAME.exit" ]]; then
  echo "JIRA_READ_ERROR=fixture" >&2
  exit "$(cat "$HERE/$NAME.exit")"
fi
[[ -f "$HERE/$NAME.raw" ]] && { cat "$HERE/$NAME.raw"; exit 0; }
[[ -f "$HERE/$NAME.json" ]] && { cat "$HERE/$NAME.json"; exit 0; }
echo "JIRA_READ_ERROR=NO_FIXTURE:$NAME" >&2
exit 4
