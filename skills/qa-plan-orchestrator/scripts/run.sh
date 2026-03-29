#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"

export NVM_DIR="$HOME/.nvm"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

usage() {
  cat <<'EOF'
Usage: bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY> [--dry-run] [--resume] [--feature-family <key>]

  ISSUE_KEY              Jira issue key (e.g. BCIN-1234)   required
  --dry-run              Skip Teams notification in Phase 7
  --resume               Continue from last completed phase (phases handle their own idempotency)
  --feature-family <key> Knowledge pack key to load (e.g. report-editor). Optional when
                         cases.json has an entry for the feature ID.

Required env vars: JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN, TEAMS_WEBHOOK_URL
Optional env vars: SPAWN_BRIDGE (auto|claude|codex|api|copilot|stub)
EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage
  exit 0
fi

# Parse args
ISSUE_KEY=""
DRY_RUN=""
FEATURE_FAMILY=""

while [[ $# -gt 0 ]]; do
  case "${1}" in
    --dry-run) DRY_RUN="true" ;;
    --resume) ;;  # phases handle their own idempotency
    --feature-family)
      shift
      FEATURE_FAMILY="${1:-}"
      if [[ -z "${FEATURE_FAMILY}" ]]; then
        printf 'Error: --feature-family requires a value\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --*)
      printf 'Unknown option: %s\n\n' "${1}" >&2
      usage >&2
      exit 1
      ;;
    *)
      if [[ -z "${ISSUE_KEY}" ]]; then
        ISSUE_KEY="${1}"
      fi
      ;;
  esac
  shift
done

if [[ -z "${ISSUE_KEY}" ]]; then
  printf 'Error: ISSUE_KEY is required\n\n' >&2
  usage >&2
  exit 1
fi

# Export control flags for child scripts
export RUN_MODE="${DRY_RUN:+dry_run}"
export DRY_RUN_FLAG="${DRY_RUN:+--dry-run}"
export ISSUE_KEY
export FEATURE_FAMILY

RUN_DIR="$(run_dir "${ISSUE_KEY}")"
mkdir -p "${RUN_DIR}"

log_info "=== QA Plan Orchestrator: ${ISSUE_KEY} [dry_run=${RUN_MODE:-no}] ==="

log_info "--- Phase 0: Runtime Setup ---"
node "${SCRIPT_DIR}/lib/runPhase.mjs" phase0 "${ISSUE_KEY}" "${RUN_DIR}"

log_info "--- Phase 1: Evidence Gathering ---"
node "${SCRIPT_DIR}/lib/runPhase.mjs" phase1 "${ISSUE_KEY}" "${RUN_DIR}"

log_info "--- Phase 2: Artifact Index ---"
node "${SCRIPT_DIR}/lib/runPhase.mjs" phase2 "${ISSUE_KEY}" "${RUN_DIR}"

log_info "--- Phase 3: Coverage Mapping ---"
node "${SCRIPT_DIR}/lib/runPhase.mjs" phase3 "${ISSUE_KEY}" "${RUN_DIR}"

log_info "--- Phase 4a: Subcategory Draft ---"
node "${SCRIPT_DIR}/lib/runPhase.mjs" phase4a "${ISSUE_KEY}" "${RUN_DIR}"

log_info "--- Phase 4b: Top-Category Draft ---"
node "${SCRIPT_DIR}/lib/runPhase.mjs" phase4b "${ISSUE_KEY}" "${RUN_DIR}"

log_info "--- Phase 5a: Review & Refactor ---"
node "${SCRIPT_DIR}/lib/runPhase.mjs" phase5a "${ISSUE_KEY}" "${RUN_DIR}"

log_info "--- Phase 5b: Checkpoint Refactor ---"
node "${SCRIPT_DIR}/lib/runPhase.mjs" phase5b "${ISSUE_KEY}" "${RUN_DIR}"

log_info "--- Phase 6: Quality Refactor ---"
node "${SCRIPT_DIR}/lib/runPhase.mjs" phase6 "${ISSUE_KEY}" "${RUN_DIR}"

log_info "--- Phase 7: Finalization ---"
node "${SCRIPT_DIR}/lib/runPhase.mjs" phase7 "${ISSUE_KEY}" "${RUN_DIR}" ${DRY_RUN_FLAG:-}

log_info "=== QA Plan Orchestrator Complete: ${ISSUE_KEY} ==="
