#!/usr/bin/env bash
set -euo pipefail

feature_key="$1"
run_dir="${2:-}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
CODE_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
# shellcheck source=/dev/null
source "${CODE_ROOT}/lib/run-trace/mainRoot.sh"
REPO_ROOT="${REPO_ROOT:-${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "${SCRIPT_DIR}")}}"

[[ -n "$feature_key" ]] || { echo "Usage: phase6.sh <feature-key> [run-dir]" >&2; exit 1; }

run_dir="${run_dir:-${REPO_ROOT}/output/qa-summary/${feature_key}}"

node "$SCRIPT_DIR/lib/publish-and-notification/phase6.mjs" "$feature_key" "$run_dir" 2>&1
