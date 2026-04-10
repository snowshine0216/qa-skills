#!/usr/bin/env bash
# Fetch Jira activity for the current user on RUN_DATE.
# Output: $RUN_DIR/context/jira_activity.json
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./common.sh
source "${SCRIPT_DIR}/common.sh"
# shellcheck source=../../../jira-cli/scripts/lib/jira-env.sh
source "${JIRA_CLI_SCRIPTS}/lib/jira-env.sh"

RUN_DATE="$1"
RUN_DIR="$(run_dir "${RUN_DATE}")"
OUT="${RUN_DIR}/context/jira_activity.json"

load_jira_env

# Skip if already fetched
[[ -f "${OUT}" ]] && { log_info "Jira: using cached ${OUT}"; exit 0; }

TODAY_START="${RUN_DATE}T00:00:00"
TOMORROW_START="$(date -j -f '%Y-%m-%d' -v+1d "${RUN_DATE}" +%Y-%m-%d 2>/dev/null || date -d "${RUN_DATE} + 1 day" +%Y-%m-%d)T00:00:00"

JQL="updated >= '${TODAY_START}' AND updated < '${TOMORROW_START}' AND (assignee = currentUser() OR reporter = currentUser()) ORDER BY updated DESC"

log_info "Jira: running JQL search for ${RUN_DATE}"

# Fetch issue list (plain text, tab-separated: key + summary + status)
raw_list=$(bash "${JIRA_CLI_SCRIPTS}/jira-run.sh" issue list \
  --plain \
  --columns "key,summary,status,type,priority" \
  --no-headers \
  -q "${JQL}" \
  --paginate 0 \
  --limit 50 2>/dev/null || true)

if [[ -z "${raw_list}" ]]; then
  log_info "Jira: no issues found for ${RUN_DATE}"
  echo '[]' > "${OUT}"
  exit 0
fi

AUTH_HEADER="Authorization: Basic $(printf '%s:%s' "${JIRA_EMAIL}" "${JIRA_API_TOKEN}" | base64)"

issues_json='[]'

while IFS=$'\t' read -r key summary status type priority; do
  [[ -z "${key}" ]] && continue

  # Fetch changelog to get today's status transitions
  transitions_json='[]'
  changelog=$(curl -sS \
    -H "${AUTH_HEADER}" \
    -H "Accept: application/json" \
    "${JIRA_BASE_URL}/rest/api/3/issue/${key}/changelog?maxResults=10" 2>/dev/null || echo '{"values":[]}')

  transitions_json=$(printf '%s' "${changelog}" | jq --arg date "${RUN_DATE}" '
    [.values[]? |
      select(.created | startswith($date)) |
      .items[]? |
      select(.field == "status") |
      {from: .fromString, to: .toString, at: .created}
    ]' 2>/dev/null || echo '[]')

  issue_url="${JIRA_BASE_URL}/browse/${key}"

  entry=$(jq -n \
    --arg key "${key}" \
    --arg summary "${summary}" \
    --arg status "${status}" \
    --arg type "${type}" \
    --arg priority "${priority}" \
    --arg url "${issue_url}" \
    --argjson transitions "${transitions_json}" \
    '{key: $key, summary: $summary, status: $status, type: $type, priority: $priority, url: $url, transitions: $transitions}')

  issues_json=$(printf '%s' "${issues_json}" | jq --argjson e "${entry}" '. += [$e]')
done < <(printf '%s\n' "${raw_list}")

printf '%s\n' "${issues_json}" > "${OUT}"
log_info "Jira: wrote $(printf '%s' "${issues_json}" | jq length) issues to ${OUT}"
