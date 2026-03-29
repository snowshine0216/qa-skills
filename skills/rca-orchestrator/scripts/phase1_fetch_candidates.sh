#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"
# shellcheck source=./lib/state.sh
source "${SCRIPT_DIR}/lib/state.sh"

RUN_DATE="$1"
RUN_DIR="$(run_dir "${RUN_DATE}")"
MANIFEST="${RUN_DIR}/manifest.json"
PHASE_NAME="fetch_candidates"

fetch_owner_api() {
  if [[ -z "${OWNER_API_URL}" ]]; then
    log_error "RCA_ORCHESTRATOR_OWNER_API_URL is not set"
    return 1
  fi
  log_info "Fetching owner API: ${OWNER_API_URL}"
  curl -sS --fail "${OWNER_API_URL}" | jq '{
    fetched_at: now | todate,
    defects: [.defects[] | select(.category == "requires_rca")]
  }' > "${RUN_DIR}/.owners-cache.json"
}

build_manifest() {
  jq -n \
    --arg run_date "${RUN_DATE}" \
    --arg ts "$(timestamp_utc)" \
    --slurpfile owners "${RUN_DIR}/.owners-cache.json" \
    '{
      run_date: $run_date,
      built_at: $ts,
      total_issues: ($owners[0].defects | length),
      issues: [
        $owners[0].defects[] | {
          issue_key: .key,
          issue_summary: .summary,
          proposed_owner: {
            display_name: .proposed_owner,
            account_id: (.proposed_owner_account_id // null)
          },
          owner_confidence: (.owner_confidence // "unknown"),
          jira_url: ("https://strategyagile.atlassian.net/browse/" + .key)
        }
      ]
    }' > "${MANIFEST}"
  rm -f "${RUN_DIR}/.owners-cache.json"
}

main() {
  trap 'mark_phase_failed "${RUN_DATE}" "${PHASE_NAME}" "$?" "${BASH_COMMAND}"' ERR
  set_task_phase "${RUN_DATE}" "${PHASE_NAME}" "in_progress"
  fetch_owner_api
  build_manifest
  set_task_phase "${RUN_DATE}" "${PHASE_NAME}" "completed"
  log_info "Phase 1 complete: $(jq '.total_issues' "${MANIFEST}") candidates"
}

main
