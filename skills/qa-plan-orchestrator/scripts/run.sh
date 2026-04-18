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
Usage: bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY> [--dry-run] [--resume] [--confluence-url <url>]

  ISSUE_KEY              Jira issue key (e.g. BCIN-1234)   required
  --dry-run              Skip Teams notification in Phase 7
  --resume               Continue from last completed phase (phases handle their own idempotency)
  --confluence-url <url> Seed Confluence page URL for Phase 0. Sets seed_confluence_url in
                         task.json, which triggers the confluence source-family agent in Phase 1.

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
CONFLUENCE_URL=""

while [[ $# -gt 0 ]]; do
  case "${1}" in
    --dry-run) DRY_RUN="true" ;;
    --resume) ;;  # phases handle their own idempotency
    --confluence-url)
      shift
      CONFLUENCE_URL="${1:-}"
      if [[ -z "${CONFLUENCE_URL}" ]]; then
        printf 'Error: --confluence-url requires a value\n\n' >&2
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
export FQPO_SEED_CONFLUENCE_URL="${CONFLUENCE_URL:-}"

RUN_DIR="$(run_dir "${ISSUE_KEY}")"
mkdir -p "${RUN_DIR}"

HOOK="${SCRIPT_DIR}/lib/costTrackerHook.mjs"

# Reads task.json (if present) and returns phase<N>_round + 1 for round-tracked
# phases, else 1. Prints "1" on any parse error so tracking keeps working.
current_round_for_phase() {
  local phase="$1"
  local run_dir="$2"
  local task_file="${run_dir}/task.json"
  if [[ ! -f "${task_file}" ]]; then
    printf '1\n'
    return
  fi
  case "${phase}" in
    phase4a|phase4b|phase5a|phase5b|phase6)
      node -e '
        const fs = require("node:fs");
        try {
          const t = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
          const r = Number(t[process.argv[2] + "_round"] || 0) + 1;
          process.stdout.write(String(r));
        } catch { process.stdout.write("1"); }
      ' "${task_file}" "${phase}" || printf '1'
      ;;
    *)
      printf '1\n'
      ;;
  esac
}

log_info "=== QA Plan Orchestrator: ${ISSUE_KEY} [dry_run=${RUN_MODE:-no}] ==="

run_phase() {
  local phase_name="$1"; shift
  local round
  round="$(current_round_for_phase "${phase_name}" "${RUN_DIR}")"
  local out
  out=$(node "${SCRIPT_DIR}/lib/runPhase.mjs" "${phase_name}" "${ISSUE_KEY}" "${RUN_DIR}" "$@")
  local phase_status=$?
  # Only emit cost events when the phase actually ran (not resumed/already-complete)
  if ! printf '%s\n' "${out}" | grep -q '^PHASE_ALREADY_COMPLETE'; then
    node "${HOOK}" start "${RUN_DIR}" "${phase_name}" "${round}" || true
    node "${HOOK}" end   "${RUN_DIR}" "${phase_name}" "${round}" || true
  fi
  printf '%s\n' "${out}"
  if printf '%s\n' "${out}" | grep -q '^SPAWN_MANIFEST:'; then
    exit 0
  fi
}

log_info "--- Phase 0: Runtime Setup ---"
run_phase phase0

log_info "--- Phase 1: Evidence Gathering ---"
run_phase phase1

log_info "--- Phase 2: Artifact Index ---"
run_phase phase2

log_info "--- Phase 3: Coverage Mapping ---"
run_phase phase3

log_info "--- Phase 4a: Subcategory Draft ---"
run_phase phase4a

log_info "--- Phase 4b: Top-Category Draft ---"
run_phase phase4b

log_info "--- Phase 5a: Review & Refactor ---"
run_phase phase5a

log_info "--- Phase 5b: Checkpoint Refactor ---"
run_phase phase5b

log_info "--- Phase 6: Quality Refactor ---"
run_phase phase6

log_info "--- Phase 7: Finalization ---"
run_phase phase7 ${DRY_RUN_FLAG:-}

log_info "=== QA Plan Orchestrator Complete: ${ISSUE_KEY} ==="

log_info "--- Cost report & improvement suggestions ---"
node "${HOOK}" aggregate "${RUN_DIR}" --run-id "${ISSUE_KEY}" || true

# suggest emits SPAWN_MANIFEST when the suggester hasn't run yet; relay it so
# the outer orchestrator dispatches the agent and re-invokes run.sh. On the
# second pass suggest finds improvement_suggestions.md and emits
# SUGGESTIONS_READY, letting us proceed to file-issues.
suggest_out=$(node "${HOOK}" suggest "${RUN_DIR}" --run-id "${ISSUE_KEY}" || true)
printf '%s\n' "${suggest_out}"
if printf '%s\n' "${suggest_out}" | grep -q '^SPAWN_MANIFEST:'; then
  exit 0
fi

node "${HOOK}" file-issues "${RUN_DIR}" --run-id "${ISSUE_KEY}" ${DRY_RUN_FLAG:-} || true
