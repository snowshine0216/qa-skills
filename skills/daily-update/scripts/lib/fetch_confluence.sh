#!/usr/bin/env bash
# Fetch Confluence pages edited by the current user today.
# Output: $RUN_DIR/context/confluence_activity.json
# Falls back to empty array on auth failure — Confluence data is optional.
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./common.sh
source "${SCRIPT_DIR}/common.sh"
# shellcheck source=../../../jira-cli/scripts/lib/jira-env.sh
source "${JIRA_CLI_SCRIPTS}/lib/jira-env.sh"

RUN_DATE="$1"
RUN_DIR="$(run_dir "${RUN_DATE}")"
OUT="${RUN_DIR}/context/confluence_activity.json"

load_jira_env

# Skip if already fetched
[[ -f "${OUT}" ]] && { log_info "Confluence: using cached ${OUT}"; exit 0; }

AUTH_HEADER="Authorization: Basic $(printf '%s:%s' "${JIRA_EMAIL}" "${JIRA_API_TOKEN}" | base64)"
CONFLUENCE_BASE="${JIRA_BASE_URL}/wiki"

# CQL: pages contributed to on RUN_DATE (date literal, not now()-relative)
CQL="contributor = currentUser() AND lastModified >= \"${RUN_DATE} 00:00\" ORDER BY lastModified DESC"
ENCODED_CQL=$(printf '%s' "${CQL}" | jq -Rr @uri)

log_info "Confluence: searching for pages edited on ${RUN_DATE}"

response=$(curl -sS \
  -H "${AUTH_HEADER}" \
  -H "Accept: application/json" \
  "${CONFLUENCE_BASE}/rest/api/content/search?cql=${ENCODED_CQL}&limit=25&expand=version,space,_links" \
  2>/dev/null || echo '{"error":"request_failed"}')

# Graceful fallback on error
if printf '%s' "${response}" | jq -e '.error' > /dev/null 2>&1; then
  log_warn "Confluence: search failed ($(printf '%s' "${response}" | jq -r '.error // "unknown"')), falling back to empty"
  echo '[]' > "${OUT}"
  exit 0
fi

pages_json=$(printf '%s' "${response}" | jq '
  if .results then
    [.results[] | {
      id: .id,
      title: .title,
      space: (.space.key // null),
      version: (.version.number // null),
      last_modified: (.version.when // null),
      url: ((.space._links.base // "") + (.space._links.webui // ._links.webui // ""))
    }]
  else []
  end' 2>/dev/null || echo '[]')

printf '%s\n' "${pages_json}" > "${OUT}"
log_info "Confluence: wrote $(printf '%s' "${pages_json}" | jq length) pages to ${OUT}"
