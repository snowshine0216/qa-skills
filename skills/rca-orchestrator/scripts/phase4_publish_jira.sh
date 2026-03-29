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
PHASE_NAME="publish_jira"

export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

publish_issue() {
  local issue_key="$1"
  local rca_file="${RUN_DIR}/rca/${issue_key}.md"
  local dry_run_flag=""
  [[ "${RUN_MODE}" == "dry_run" ]] && dry_run_flag="--dry-run"

  node "${SCRIPT_DIR}/lib/publish-jira.mjs" \
    "${issue_key}" \
    "${rca_file}" \
    "${OWNER_MANAGER_MAPPING}" \
    ${dry_run_flag}
}

main() {
  trap 'mark_phase_failed "${RUN_DATE}" "${PHASE_NAME}" "$?" "${BASH_COMMAND}"' ERR
  set_task_phase "${RUN_DATE}" "${PHASE_NAME}" "in_progress"

  local total
  total=$(jq '.issues | length' "${MANIFEST}")
  log_info "Phase 4: publishing ${total} issues (dry_run=${RUN_MODE:-no})"

  while IFS= read -r issue_key; do
    local generation_status rca_file desc_ok=false comment_ok=false
    [[ -z "${issue_key}" ]] && continue
    rca_file="${RUN_DIR}/rca/${issue_key}.md"
    generation_status=$(jq -r --arg k "${issue_key}" '.items[$k].status // "missing"' "${RUN_DIR}/task.json")

    if [[ "${generation_status}" != "generated" ]]; then
      set_jira_publish_result "${RUN_DATE}" "${issue_key}" false false "skipped_no_rca"
      set_task_item "${RUN_DATE}" "${issue_key}" "publish_skipped_no_rca"
      continue
    fi

    if [[ ! -f "${rca_file}" ]]; then
      set_jira_publish_result "${RUN_DATE}" "${issue_key}" false false "skipped_no_rca"
      set_task_item "${RUN_DATE}" "${issue_key}" "publish_skipped_no_rca"
      continue
    fi

    if publish_issue "${issue_key}"; then
      set_jira_publish_result "${RUN_DATE}" "${issue_key}" true true "success"
      set_task_item "${RUN_DATE}" "${issue_key}" "published"
    else
      set_jira_publish_result "${RUN_DATE}" "${issue_key}" false false "failed"
      set_task_item "${RUN_DATE}" "${issue_key}" "publish_failed"
    fi
  done < <(jq -r '.issues[].issue_key' "${MANIFEST}")

  set_run_field "${RUN_DATE}" ".jira_published_at = \"$(timestamp_utc)\""
  set_task_phase "${RUN_DATE}" "${PHASE_NAME}" "completed"
  log_info "Phase 4 complete."
}

main
