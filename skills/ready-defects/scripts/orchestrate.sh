#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
CODE_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
# shellcheck source=/dev/null
source "${CODE_ROOT}/lib/run-trace/mainRoot.sh"
REPO_ROOT="${REPO_ROOT:-${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "${SCRIPT_DIR}")}}"

REFRESH_MODE="${1:-}"
RUN_KEY=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --run-key)
      [[ -n "${2:-}" ]] || { echo "Missing value for --run-key" >&2; exit 1; }
      RUN_KEY="$2"; shift 2 ;;
    use_existing|resume|full_regenerate|generate_from_cache|smart_refresh)
      REFRESH_MODE="$1"; shift ;;
    *)
      echo "Unknown argument: $1" >&2
      echo "Usage: orchestrate.sh [refresh_mode] [--run-key <key>]" >&2
      exit 1 ;;
  esac
done

[[ -z "$RUN_KEY" ]] && RUN_KEY="ready-defects-$(date +%Y-%m-%d)"

RUN_DIR="${REPO_ROOT}/output/ready-defects/${RUN_KEY}"
mkdir -p "$RUN_DIR/context/spawn_results" "$RUN_DIR/archive"

export SELECTED_MODE="${REFRESH_MODE:-}"
export RUN_KEY

for phase in 0 1 2 3; do
  phase_script="$SCRIPT_DIR/phase${phase}.sh"
  output="$("$phase_script" "$RUN_KEY" "$RUN_DIR" 2>&1)" || {
    echo "$output"
    exit 1
  }
  echo "$output"

  if [[ "$phase" == "0" && "$output" == *"PHASE0_USE_EXISTING"* ]]; then
    exit 0
  fi

  if [[ "$output" == *"SPAWN_MANIFEST:"* ]]; then
    manifest_path="$(echo "$output" | sed -n 's/^SPAWN_MANIFEST:[[:space:]]*//p' | head -n1)"
    # The test seam materializes stub outputs in-process and continues; every
    # real run hands the manifest to the calling agent, which dispatches it and
    # re-enters via --post (CLAUDE.md "Spawn Bridge").
    if [[ "${TEST_SPAWN_OUTPUT_MODE:-}" != "materialize" ]]; then
      exit 0
    fi
    node "$SCRIPT_DIR/spawn_from_manifest.mjs" "$manifest_path" --cwd "$RUN_DIR"
    post_output="$("$phase_script" "$RUN_KEY" "$RUN_DIR" --post 2>&1)" || {
      echo "$post_output"
      exit 1
    }
    echo "$post_output"
  fi
done
