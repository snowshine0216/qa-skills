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
Usage: bash skills/qa-browser-test/scripts/run.sh [options]

Required:
  --qa-plan <path>           Path to qa_plan_final.md
  --env-url <url>            Test environment URL

Optional:
  --run-id <id>              Run identifier (defaults to basename of qa-plan parent dir)
  --create-objects           Enable test object creation (Stage 5)
  --platform-config <path>   Pre-supplied platform object config JSON (optional)
  --no-headless              Show browser (disable headless mode)
  --credentials <user:pass>  Login credentials (prefer env vars instead)
  --scenario-timeout <min>   Per-scenario timeout in minutes (default: 10)
  --batch-size <n>           Scenarios per execution batch (default: 8)
  --resume <ISSUE_KEY>       Resume an interrupted run
  --scenario <ids>           Run only specified scenario IDs (comma-separated)
  --status <RUN_ID>          Print run status and exit

Debug:
  --debug                    Enable debug logging (writes debug.md to run dir)
  --dry-run                  Run Stages 1-5 only (init, prereqs, dep classification, test plan, review); skip execution

Credentials: Set QA_BROWSER_TEST_USER and QA_BROWSER_TEST_PASS env vars (preferred),
             or use --credentials user:pass (visible in process list — less secure).

Examples:
  # Basic run
  bash run.sh --qa-plan path/to/plan.md --env-url https://example.com

  # Debug + dry run (validate plan without executing)
  bash run.sh --qa-plan plan.md --env-url https://example.com --debug --dry-run

  # Resume failed run, single scenario, non-headless browser
  bash run.sh --resume BCIN-2681 --scenario scenario-05 --no-headless --debug
EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage
  exit 0
fi

# Quick --status check (before full arg parse)
if [[ "${1:-}" == "--status" ]]; then
  STATUS_RUN_ID="${2:-}"
  if [[ -z "${STATUS_RUN_ID}" ]]; then
    printf 'Error: --status requires a RUN_ID\n\n' >&2
    usage >&2
    exit 1
  fi
  STATUS_DIR="$(run_dir "${STATUS_RUN_ID}")"
  if [[ ! -d "${STATUS_DIR}" ]]; then
    log_error "No run found at ${STATUS_DIR}"
    exit 1
  fi
  node "${SCRIPT_DIR}/lib/showStatus.mjs" "${STATUS_DIR}"
  exit 0
fi

# Parse args
QA_PLAN=""
ENV_URL=""
RUN_ID=""
CREATE_OBJECTS=""
NO_HEADLESS=""
CREDENTIALS_FLAG=""
SCENARIO_TIMEOUT="10"
BATCH_SIZE="8"
RESUME_KEY=""
DEBUG_FLAG=""
DRY_RUN=""
SCENARIO_FILTER=""
PLATFORM_CONFIG=""

while [[ $# -gt 0 ]]; do
  case "${1}" in
    --qa-plan)
      shift
      QA_PLAN="${1:-}"
      if [[ -z "${QA_PLAN}" ]]; then
        printf 'Error: --qa-plan requires a path\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --env-url)
      shift
      ENV_URL="${1:-}"
      if [[ -z "${ENV_URL}" ]]; then
        printf 'Error: --env-url requires a URL\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --run-id)
      shift
      RUN_ID="${1:-}"
      if [[ -z "${RUN_ID}" ]]; then
        printf 'Error: --run-id requires a value\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --create-objects) CREATE_OBJECTS="true" ;;
    --no-headless) NO_HEADLESS="true" ;;
    --credentials)
      shift
      CREDENTIALS_FLAG="${1:-}"
      if [[ -z "${CREDENTIALS_FLAG}" ]]; then
        printf 'Error: --credentials requires user:pass\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --scenario-timeout)
      shift
      SCENARIO_TIMEOUT="${1:-10}"
      ;;
    --batch-size)
      shift
      BATCH_SIZE="${1:-8}"
      ;;
    --resume)
      shift
      RESUME_KEY="${1:-}"
      if [[ -z "${RESUME_KEY}" ]]; then
        printf 'Error: --resume requires an ISSUE_KEY\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --debug) DEBUG_FLAG="true" ;;
    --dry-run) DRY_RUN="true" ;;
    --platform-config)
      shift
      PLATFORM_CONFIG="${1:-}"
      if [[ -z "${PLATFORM_CONFIG}" ]]; then
        printf 'Error: --platform-config requires a path\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --scenario)
      shift
      SCENARIO_FILTER="${1:-}"
      if [[ -z "${SCENARIO_FILTER}" ]]; then
        printf 'Error: --scenario requires comma-separated IDs\n\n' >&2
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
      printf 'Unexpected argument: %s\n\n' "${1}" >&2
      usage >&2
      exit 1
      ;;
  esac
  shift
done

# Handle resume mode
if [[ -n "${RESUME_KEY}" ]]; then
  RUN_ID="${RESUME_KEY}"
  RUN_DIR="$(run_dir "${RUN_ID}")"
  if [[ ! -d "${RUN_DIR}" ]]; then
    log_error "No existing run found at ${RUN_DIR}"
    exit 1
  fi
  log_info "=== Resuming qa-browser-test: ${RUN_ID} ==="
else
  # Validate required args
  if [[ -z "${QA_PLAN}" ]]; then
    printf 'Error: --qa-plan is required\n\n' >&2
    usage >&2
    exit 1
  fi
  if [[ ! -f "${QA_PLAN}" ]]; then
    log_error "QA plan file not found: ${QA_PLAN}"
    exit 1
  fi
  if [[ -z "${ENV_URL}" ]]; then
    printf 'Error: --env-url is required\n\n' >&2
    usage >&2
    exit 1
  fi

  # Default run ID from qa-plan parent directory name
  if [[ -z "${RUN_ID}" ]]; then
    RUN_ID="$(basename "$(dirname "${QA_PLAN}")")"
  fi
  RUN_DIR="$(run_dir "${RUN_ID}")"
  mkdir -p "${RUN_DIR}"
  log_info "=== qa-browser-test: ${RUN_ID} ==="
fi

# Validate browser binary
check_browser_binary || exit 1

# Validate credentials
check_credentials "${CREDENTIALS_FLAG}" || exit 1

# Set headless mode
if [[ -n "${NO_HEADLESS}" ]]; then
  export GSTACK_BROWSE_HEADLESS=false
  log_info "Headless mode: disabled"
else
  log_info "Headless mode: enabled (default)"
fi

# Export for child scripts
export RUN_ID
export QA_PLAN
export ENV_URL
export CREATE_OBJECTS
export SCENARIO_TIMEOUT
export BATCH_SIZE
if [[ -n "${SCENARIO_FILTER}" ]]; then
  export SCENARIO_FILTER
  log_info "Scenario filter: ${SCENARIO_FILTER}"
fi
if [[ -n "${DEBUG_FLAG}" ]]; then
  export DEBUG_MODE=true
  log_info "Debug mode: enabled (output: ${RUN_DIR}/debug.md)"
fi

# Stage runner
run_stage() {
  local stage_name="$1"; shift
  local out
  out=$(node "${SCRIPT_DIR}/lib/runStage.mjs" "${stage_name}" "${RUN_DIR}" "$@")
  printf '%s\n' "${out}"
  if printf '%s\n' "${out}" | grep -q '^SPAWN_MANIFEST:'; then
    exit 0
  fi
}

log_info "--- Stage 1: Init ---"
run_stage init \
  --qa-plan "${QA_PLAN:-}" \
  --env-url "${ENV_URL:-}" \
  --user "${QA_BROWSER_TEST_USER}" \
  ${CREATE_OBJECTS:+--create-objects}

log_info "--- Stage 2: Prerequisite Analysis ---"
run_stage prerequisite_analysis \
  ${PLATFORM_CONFIG:+--platform-config "${PLATFORM_CONFIG}"}

log_info "--- Stage 3: Dependency Classification ---"
run_stage dependency_classification \
  ${PLATFORM_CONFIG:+--platform-config "${PLATFORM_CONFIG}"}

log_info "--- Stage 4: Test Plan Creation ---"
run_stage test_plan

log_info "--- Stage 5: Review ---"
run_stage review

if [[ -n "${DRY_RUN}" ]]; then
  log_info "=== Dry run complete. Test plan at: ${RUN_DIR}/test_plan.json ==="
  exit 0
fi

log_info "--- Stage 6: Object Creation ---"
run_stage object_creation

log_info "--- Stage 7: Test Execution ---"
run_stage execution --scenario-timeout "${SCENARIO_TIMEOUT}"

log_info "--- Stage 8: Learning Capture ---"
run_stage learning

log_info "=== qa-browser-test Complete: ${RUN_ID} ==="
