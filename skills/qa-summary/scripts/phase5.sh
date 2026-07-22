#!/usr/bin/env bash
set -euo pipefail

feature_key="$1"
run_dir="${2:-}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"

[[ -n "$feature_key" ]] || { echo "Usage: phase5.sh <feature-key> [run-dir]" >&2; exit 1; }

run_dir="${run_dir:-${REPO_ROOT}/output/qa-summary/${feature_key}}"
# Resolve to absolute path so node can pass it to child processes with different cwd
if [[ "$run_dir" != /* ]]; then
  run_dir="${REPO_ROOT}/${run_dir}"
fi
mkdir -p "$run_dir/context"

node "$SCRIPT_DIR/lib/publish-and-notification/phase5.mjs" "$feature_key" "$run_dir" 2>&1
