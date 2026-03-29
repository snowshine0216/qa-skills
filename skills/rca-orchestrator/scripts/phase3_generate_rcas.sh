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
PHASE_NAME="generate_rcas"

export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

build_generation_manifest() {
  local gen_manifest="${RUN_DIR}/.gen-manifest.json"
  local issues_json

  issues_json=$(jq -c '[
    .issues[] |
    select(
      (input_filename | ltrimstr("'"${RUN_DIR}"'/rca-input/") | rtrimstr(".json") | . as $key |
      true)
    ) |
    {
      issue_key,
      rca_input_file: ("'"${RUN_DIR}"'/rca-input/" + .issue_key + ".json"),
      rca_output_file: ("'"${RUN_DIR}"'/rca/" + .issue_key + ".md")
    }
  ]' "${MANIFEST}")

  # Filter to only issues that have an rca-input file
  local filtered_issues='[]'
  while IFS= read -r issue_key; do
    [[ -z "${issue_key}" ]] && continue
    local input_file="${RUN_DIR}/rca-input/${issue_key}.json"
    if [[ -f "${input_file}" ]]; then
      local entry
      entry=$(jq -n \
        --arg issue_key "${issue_key}" \
        --arg rca_input_file "${input_file}" \
        --arg rca_output_file "${RUN_DIR}/rca/${issue_key}.md" \
        '{ issue_key: $issue_key, rca_input_file: $rca_input_file, rca_output_file: $rca_output_file }')
      filtered_issues=$(printf '%s\n' "${filtered_issues}" | jq --argjson entry "${entry}" '. += [$entry]')
    fi
  done < <(jq -r '.issues[].issue_key' "${MANIFEST}")

  jq -n \
    --arg run_date "${RUN_DATE}" \
    --arg ts "$(timestamp_utc)" \
    --argjson issues "${filtered_issues}" \
    '{ run_date: $run_date, built_at: $ts, issues: $issues }' > "${gen_manifest}"

  printf '%s\n' "${gen_manifest}"
}

run_state_machine() {
  local spawn_results="$1"

  while IFS= read -r item; do
    local issue_key status output_file
    issue_key=$(printf '%s\n' "${item}" | jq -r '.issueKey')
    status=$(printf '%s\n' "${item}" | jq -r '.status')
    output_file=$(printf '%s\n' "${item}" | jq -r '.outputFile')

    set_run_field "${RUN_DATE}" \
      ".spawn_sessions[\"${issue_key}\"] = {status: \"${status}\"}"

    if [[ "${status}" == "completed" || "${status}" == "reused" ]] && [[ -f "${output_file}" ]]; then
      set_task_item "${RUN_DATE}" "${issue_key}" "generated"
      set_run_field "${RUN_DATE}" ".subtask_timestamps[\"${issue_key}\"] = \"$(timestamp_utc)\""
    else
      set_task_item "${RUN_DATE}" "${issue_key}" "generation_failed"
    fi
  done < <(jq -c '.results[]' "${spawn_results}")

  local terminal_count manifest_total
  terminal_count=$(jq '[.items[] | select(.status=="generated" or .status=="generation_failed" or .status=="generation_skipped_fetch_failed")] | length' "${RUN_DIR}/task.json")
  manifest_total=$(jq '.total_issues' "${MANIFEST}")
  if [[ "${terminal_count}" -ne "${manifest_total}" ]]; then
    fail_phase_and_exit "${RUN_DATE}" "${PHASE_NAME}" 1 \
      "Phase 3 terminal completeness mismatch: terminal_count=${terminal_count} manifest_total=${manifest_total}"
  fi
}

post_handler() {
  # Called after orchestrator subagents have written their rca output files.
  # Does NOT re-stamp in_progress (state was already set by initial invocation).
  trap 'mark_phase_failed "${RUN_DATE}" "${PHASE_NAME}" "$?" "${BASH_COMMAND}"' ERR

  local gen_manifest="${RUN_DIR}/.gen-manifest.json"
  local spawn_results="${RUN_DIR}/spawn-results.json"

  # Synthesize spawn-results.json from gen_manifest + file existence
  local results='[]'
  while IFS= read -r entry; do
    local issue_key rca_output_file status
    issue_key=$(printf '%s\n' "${entry}" | jq -r '.issue_key')
    rca_output_file=$(printf '%s\n' "${entry}" | jq -r '.rca_output_file')
    if [[ -f "${rca_output_file}" ]]; then
      status="completed"
    else
      status="failed"
    fi
    local result
    result=$(jq -n \
      --arg issueKey "${issue_key}" \
      --arg status "${status}" \
      --arg outputFile "${rca_output_file}" \
      '{ issueKey: $issueKey, status: $status, outputFile: $outputFile }')
    results=$(printf '%s\n' "${results}" | jq --argjson r "${result}" '. += [$r]')
  done < <(jq -c '.issues[]' "${gen_manifest}")

  local total_gen
  total_gen=$(jq '.issues | length' "${gen_manifest}")
  jq -n \
    --arg generated_at "$(timestamp_utc)" \
    --argjson total_issues "${total_gen}" \
    --argjson results "${results}" \
    '{ generated_at: $generated_at, total_issues: $total_issues, results: $results }' > "${spawn_results}"

  run_state_machine "${spawn_results}"

  set_run_field "${RUN_DATE}" ".output_generated_at = \"$(timestamp_utc)\""
  set_task_phase "${RUN_DATE}" "${PHASE_NAME}" "completed"
  log_info "Phase 3 complete (post)."
}

main() {
  trap 'mark_phase_failed "${RUN_DATE}" "${PHASE_NAME}" "$?" "${BASH_COMMAND}"' ERR
  set_task_phase "${RUN_DATE}" "${PHASE_NAME}" "in_progress"

  # Mark issues with missing rca-input as skipped
  while IFS= read -r issue_key; do
    [[ -z "${issue_key}" ]] && continue
    if [[ ! -f "${RUN_DIR}/rca-input/${issue_key}.json" ]]; then
      set_task_item "${RUN_DATE}" "${issue_key}" "generation_skipped_fetch_failed"
      set_run_field "${RUN_DATE}" \
        ".spawn_sessions[\"${issue_key}\"] = {status: \"not_spawned\", reason: \"missing_rca_input\"}"
    fi
  done < <(jq -r '.issues[].issue_key' "${MANIFEST}")

  local gen_manifest spawn_results="${RUN_DIR}/spawn-results.json"
  gen_manifest="$(build_generation_manifest)"

  local total_gen
  total_gen=$(jq '.issues | length' "${gen_manifest}")

  # [E-2 fix] Short-circuit when no issues — write empty spawn-results.json and fall through
  if [[ "${total_gen}" -eq 0 ]]; then
    printf '{"generated_at":"%s","total_issues":0,"results":[]}\n' "$(timestamp_utc)" > "${spawn_results}"
  elif [[ "${SPAWN_BRIDGE:-}" == "orchestrator" ]]; then
    local orch_manifest="${RUN_DIR}/.orch-manifest.json"
    jq -n --argjson issues "$(jq '.issues' "${gen_manifest}")" '{
      requests: ($issues | map({
        openclaw: {
          args: {
            task: ("Generate an RCA for Jira issue " + .issue_key + ". Input context is in " + .rca_input_file),
            label: .issue_key,
            mode: "run",
            runtime: "subagent",
            output_file: .rca_output_file
          }
        }
      }))
    }' > "${orch_manifest}"
    echo "SPAWN_MANIFEST: ${orch_manifest}"
    exit 0
  else
    local reuse_flag=""
    [[ "${REUSE_OUTPUT}" == "true" ]] && reuse_flag="--reuse"
    node "${SCRIPT_DIR}/lib/generate-rcas.mjs" "${gen_manifest}" "${spawn_results}" ${reuse_flag}
  fi

  run_state_machine "${spawn_results}"

  set_run_field "${RUN_DATE}" ".output_generated_at = \"$(timestamp_utc)\""
  set_task_phase "${RUN_DATE}" "${PHASE_NAME}" "completed"
  log_info "Phase 3 complete."
}

if [[ "${2:-}" == "--post" ]]; then
  post_handler
else
  main
fi
