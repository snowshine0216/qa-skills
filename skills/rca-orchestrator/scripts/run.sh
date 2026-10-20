#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"

usage() {
  cat <<'EOF'
Usage: bash skills/rca-orchestrator/scripts/run.sh [YYYY-MM-DD] [--reuse]

DEPRECATED (T13, ADR-0047): RCAs come from the RCA bot and are posted by Jira Bot
as comments. Phases 0-3 still run; phase 4 (publish to Jira) is RETIRED and
stops the run, so phase 5 is never reached.

  YYYY-MM-DD   Date to run for (default: today in Asia/Shanghai)
  --reuse      Phase 3: skip RCA generation if output/<date>/rca/ISSUE_KEY.md already exists
EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage
  exit 0
fi

# Parse args
RUN_DATE=""
REUSE=""

for arg in "$@"; do
  case "${arg}" in
    --reuse)   REUSE="true" ;;
    --*)
      printf 'Unknown option: %s\n\n' "${arg}" >&2
      usage >&2
      exit 1
      ;;
    *)
      if [[ -z "${RUN_DATE}" ]]; then
        RUN_DATE="${arg}"
      fi
      ;;
  esac
done

RUN_DATE="${RUN_DATE:-$(TZ="${DEFAULT_RUN_TZ}" date +%Y-%m-%d)}"

# Export control flags for child scripts
export REUSE_OUTPUT="${REUSE:-}"

log_info "=== RCA Orchestrator: ${RUN_DATE} [reuse=${REUSE_OUTPUT:-no}] ==="

phase0_output=$(bash "${SCRIPT_DIR}/phase0_check_resume.sh" "${RUN_DATE}")
printf '%s\n' "${phase0_output}"

if printf '%s\n' "${phase0_output}" | grep -q '^RUN_DECISION=stop$'; then
  log_info "Phase 0 requested stop; exiting cleanly."
  exit 0
fi

if phase_not_done "${RUN_DATE}" "fetch_candidates"; then
  bash "${SCRIPT_DIR}/phase1_fetch_candidates.sh" "${RUN_DATE}"
fi

if phase_not_done "${RUN_DATE}" "fetch_issues"; then
  bash "${SCRIPT_DIR}/phase2_fetch_issues.sh" "${RUN_DATE}"
fi

if phase_not_done "${RUN_DATE}" "generate_rcas"; then
  phase3_out=$(bash "${SCRIPT_DIR}/phase3_generate_rcas.sh" "${RUN_DATE}")
  printf '%s\n' "${phase3_out}"
  if printf '%s\n' "${phase3_out}" | grep -q '^SPAWN_MANIFEST:'; then
    exit 0
  fi
fi

# Phase 4 is RETIRED (ADR-0047): it exits non-zero with RETIRED, and under
# `set -e` that ends the run here. Phase 5 (summary + Feishu) reported on what
# phase 4 published, so it is no longer reached.
bash "${SCRIPT_DIR}/phase4_publish_jira.sh" "${RUN_DATE}"
