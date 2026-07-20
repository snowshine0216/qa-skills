#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# #374: --help must not pay for the environment it never uses. Sourcing nvm costs
# ~0.38s (≈100% of a --help invocation) and the helpers below can abort under
# `set -e` when config is unresolvable, so a pure-bash usage heredoc is answered
# here, before any of it. Guarded by tests/bash/run-sh-help-no-nvm.bats.
usage() {
  cat <<'EOF'
Usage: bash skills/daily-update/scripts/run.sh [YYYY-MM-DD] [--repo owner/repo]... [--materials /path] [--dry-run] [--post]

  YYYY-MM-DD      Date to generate update for (default: today in Asia/Shanghai)
  --repo          Ad-hoc GitHub repo to include (repeatable)
  --materials     Path to folder of user-provided context files
                  (default: output/daily-update/<date>/materials/ — drop files there)
  --dry-run       Fetch data and build context but skip LLM synthesis
  --post          Phase 3 post-handler: verify agent output and mark complete
EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage; exit 0
fi
# shellcheck source=./lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"
# shellcheck source=./lib/state.sh
source "${SCRIPT_DIR}/lib/state.sh"

export NVM_DIR="$HOME/.nvm"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"


# ---- Arg parsing ----
RUN_DATE=""
EXTRA_REPOS=()
MATERIALS_PATH=""
DRY_RUN=""
POST_MODE=""

for arg in "$@"; do
  case "${arg}" in
    --dry-run)  DRY_RUN="true" ;;
    --post)     POST_MODE="true" ;;
    --help|-h)  usage; exit 0 ;;
    --repo=*)
      _repo_val="${arg#--repo=}"
      if [[ "${_repo_val}" =~ ^[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+$ ]]; then
        EXTRA_REPOS+=("${_repo_val}")
      else
        log_error "Invalid --repo value: '${_repo_val}' (expected owner/repo format)"; exit 1
      fi
      ;;
    --materials=*) MATERIALS_PATH="${arg#--materials=}" ;;
    --*)
      # Handle two-arg forms on next iteration via a flag
      ;;
    *)
      if [[ -z "${RUN_DATE}" && "${arg}" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
        RUN_DATE="${arg}"
      fi
      ;;
  esac
done

# Two-arg forms: --repo <val>, --materials <val>
prev=""
for arg in "$@"; do
  if [[ "${prev}" == "--repo" ]]; then
    if [[ "${arg}" =~ ^[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+$ ]]; then
      EXTRA_REPOS+=("${arg}")
    else
      log_error "Invalid --repo value: '${arg}' (expected owner/repo format)"; exit 1
    fi
  elif [[ "${prev}" == "--materials" ]]; then
    MATERIALS_PATH="${arg}"
  fi
  prev="${arg}"
done

RUN_DATE="${RUN_DATE:-$(TZ="${DEFAULT_RUN_TZ}" date +%Y-%m-%d)}"
RUN_DIR="$(run_dir "${RUN_DATE}")"

# Default materials path to the in-repo materials folder for this run
if [[ -z "${MATERIALS_PATH}" ]]; then
  MATERIALS_PATH="${RUN_DIR}/materials"
fi

# ---- Phase 3 --post handler ----
if [[ "${POST_MODE}" == "true" ]]; then
  OUTPUT_FILE="${RUN_DIR}/daily-update.md"
  if [[ ! -f "${OUTPUT_FILE}" ]]; then
    log_error "Phase 3 --post: daily-update.md not found at ${OUTPUT_FILE}"
    mark_phase_failed "${RUN_DATE}" "generate_update" 1 "daily-update.md missing after agent run"
    exit 1
  fi
  set_run_field "${RUN_DATE}" '.output_generated_at = "'"$(timestamp_utc)"'"'
  set_task_phase "${RUN_DATE}" "generate_update" "completed"
  log_info "Phase 3 --post: daily-update.md verified at ${OUTPUT_FILE}"
  exit 0
fi

# ---- Build repos JSON array ----
BASE_REPOS=$(jq -r '[.github.repos[]]' "${SOURCES_CONFIG}")
if [[ ${#EXTRA_REPOS[@]} -gt 0 ]]; then
  EXTRA_JSON=$(printf '%s\n' "${EXTRA_REPOS[@]}" | jq -R . | jq -s .)
  REPOS_JSON=$(jq -n --argjson base "${BASE_REPOS}" --argjson extra "${EXTRA_JSON}" '$base + $extra | unique')
else
  REPOS_JSON="${BASE_REPOS}"
fi

log_info "=== Daily Update: ${RUN_DATE} [dry_run=${DRY_RUN:-no}] ==="
log_info "Repos: $(printf '%s' "${REPOS_JSON}" | jq -r '.[]' | tr '\n' ' ')"

# ---- Phase 0: Setup ----
if phase_not_done "${RUN_DATE}" "setup"; then
  trap 'mark_phase_failed "${RUN_DATE}" "setup" "$?" "${BASH_COMMAND}"' ERR

  # Check for existing completed output
  if [[ -f "${RUN_DIR}/daily-update.md" ]] && ! phase_not_done "${RUN_DATE}" "finalize"; then
    log_info "Daily update already complete for ${RUN_DATE}. Use --dry-run to re-fetch data."
    exit 0
  fi

  setup_run_dirs "${RUN_DATE}"
  init_task_json "${RUN_DATE}"
  init_run_json "${RUN_DATE}"

  # Validate env
  : "${JIRA_BASE_URL:?JIRA_BASE_URL is required}"
  : "${JIRA_EMAIL:?JIRA_EMAIL is required}"
  : "${JIRA_API_TOKEN:?JIRA_API_TOKEN is required}"

  if ! /opt/homebrew/bin/gh auth status > /dev/null 2>&1; then
    log_error "GitHub CLI not authenticated. Run: gh auth login"
    exit 1
  fi

  materials_path_json=$([ -n "${MATERIALS_PATH}" ] && printf '%s' "${MATERIALS_PATH}" | jq -Rs . || echo 'null')
  set_run_field "${RUN_DATE}" \
    ".repos = $(printf '%s' "${REPOS_JSON}") |
     .dry_run = $([ -n "${DRY_RUN}" ] && echo 'true' || echo 'false') |
     .materials_path = ${materials_path_json}"

  set_task_phase "${RUN_DATE}" "setup" "completed"
  trap - ERR
fi

# ---- Phase 1: Fetch sources (parallel) ----
if phase_not_done "${RUN_DATE}" "fetch_sources"; then
  trap 'mark_phase_failed "${RUN_DATE}" "fetch_sources" "$?" "${BASH_COMMAND}"' ERR
  set_task_phase "${RUN_DATE}" "fetch_sources" "in_progress"

  bash "${SCRIPT_DIR}/lib/fetch_jira.sh" "${RUN_DATE}" &
  pid_jira=$!
  bash "${SCRIPT_DIR}/lib/fetch_confluence.sh" "${RUN_DATE}" &
  pid_conf=$!
  bash "${SCRIPT_DIR}/lib/fetch_github.sh" "${RUN_DATE}" "${REPOS_JSON}" &
  pid_gh=$!

  wait "${pid_jira}"; rc_jira=$?
  wait "${pid_conf}"; rc_conf=$?
  wait "${pid_gh}"; rc_gh=$?
  (( rc_jira + rc_conf + rc_gh == 0 )) || { log_error "One or more fetch jobs failed"; exit 1; }

  bash "${SCRIPT_DIR}/lib/collect_materials.sh" "${RUN_DATE}" "${MATERIALS_PATH}"

  set_run_field "${RUN_DATE}" '.data_fetched_at = "'"$(timestamp_utc)"'"'
  set_task_phase "${RUN_DATE}" "fetch_sources" "completed"
  trap - ERR
fi

# ---- Phase 2: Build context ----
if phase_not_done "${RUN_DATE}" "build_context"; then
  trap 'mark_phase_failed "${RUN_DATE}" "build_context" "$?" "${BASH_COMMAND}"' ERR
  set_task_phase "${RUN_DATE}" "build_context" "in_progress"

  bash "${SCRIPT_DIR}/lib/build_context.sh" "${RUN_DATE}" "${RUN_DIR}"

  set_task_phase "${RUN_DATE}" "build_context" "completed"
  trap - ERR
fi

# ---- Phase 3: Generate update ----
if phase_not_done "${RUN_DATE}" "generate_update"; then
  trap 'mark_phase_failed "${RUN_DATE}" "generate_update" "$?" "${BASH_COMMAND}"' ERR
  set_task_phase "${RUN_DATE}" "generate_update" "in_progress"

  if [[ "${DRY_RUN}" == "true" ]]; then
    log_info "Phase 3: --dry-run; skipping LLM synthesis. Context at: ${RUN_DIR}/context/context.json"
    set_task_phase "${RUN_DATE}" "generate_update" "completed"
  else
    # Guard against re-entry: if manifest already exists, the orchestrator is mid-flight
    if [[ -f "${RUN_DIR}/spawn_manifest.json" ]]; then
      log_info "Phase 3: spawn_manifest.json already exists — orchestrator in-flight, exiting"
      exit 0
    fi
    node "${SCRIPT_DIR}/lib/build_spawn_manifest.mjs" "${RUN_DATE}" "${RUN_DIR}"
    exit 0
  fi
  trap - ERR
fi

# ---- Phase 4: Publish to Confluence ----
if [[ "${DRY_RUN}" != "true" ]] && phase_not_done "${RUN_DATE}" "publish_confluence"; then
  trap 'mark_phase_failed "${RUN_DATE}" "publish_confluence" "$?" "${BASH_COMMAND}"' ERR
  set_task_phase "${RUN_DATE}" "publish_confluence" "in_progress"

  CONF_SPACE=$(jq -r '.confluence.publish.space_key // ""' "${SOURCES_CONFIG}")
  CONF_PARENT=$(jq -r '.confluence.publish.parent_page_id // ""' "${SOURCES_CONFIG}")
  CONF_PUBLISH_SCRIPT="${SCRIPT_DIR}/../../confluence/scripts/run-confluence-publish.sh"

  if [[ -z "${CONF_SPACE}" || -z "${CONF_PARENT}" ]]; then
    log_info "Phase 4: confluence.publish not configured in sources.json — skipping"
    set_task_phase "${RUN_DATE}" "publish_confluence" "skipped"
  elif [[ ! -f "${CONF_PUBLISH_SCRIPT}" ]]; then
    log_info "Phase 4: confluence publish script not found — skipping"
    set_task_phase "${RUN_DATE}" "publish_confluence" "skipped"
  else
    PAGE_TITLE="Daily Update ${RUN_DATE}"
    HTML_OUT="${RUN_DIR}/context/daily-update.html"
    publish_out=$(bash "${CONF_PUBLISH_SCRIPT}" \
      --input "${RUN_DIR}/daily-update.md" \
      --space "${CONF_SPACE}" \
      --title "${PAGE_TITLE}" \
      --parent-id "${CONF_PARENT}" \
      --output-html "${HTML_OUT}" 2>&1)
    page_id=$(printf '%s' "${publish_out}" | grep '^page_id=' | cut -d= -f2)
    log_info "Phase 4: published to Confluence page ${page_id} (title: ${PAGE_TITLE})"
    set_run_field "${RUN_DATE}" ".confluence_page_id = \"${page_id}\""
    set_task_phase "${RUN_DATE}" "publish_confluence" "completed"
  fi
  trap - ERR
fi

# ---- Phase 5: Finalize ----
if phase_not_done "${RUN_DATE}" "finalize"; then
  trap 'mark_phase_failed "${RUN_DATE}" "finalize" "$?" "${BASH_COMMAND}"' ERR
  set_task_phase "${RUN_DATE}" "finalize" "in_progress"
  clear_run_error "${RUN_DATE}"
  set_task_overall_status "${RUN_DATE}" "completed"
  set_task_phase "${RUN_DATE}" "finalize" "completed"
  trap - ERR
fi

log_info "=== Daily Update Complete: ${RUN_DATE} ==="
if [[ "${DRY_RUN}" == "true" ]]; then
  log_info "Context: ${RUN_DIR}/context/context.json (dry-run, no daily-update.md generated)"
else
  CONF_PAGE_ID=$(jq -r '.confluence_page_id // ""' "${RUN_DIR}/run.json" 2>/dev/null || true)
  log_info "Output: ${RUN_DIR}/daily-update.md"
  [[ -n "${CONF_PAGE_ID}" ]] && log_info "Confluence: https://microstrategy.atlassian.net/wiki/pages/viewpage.action?pageId=${CONF_PAGE_ID}"
fi
