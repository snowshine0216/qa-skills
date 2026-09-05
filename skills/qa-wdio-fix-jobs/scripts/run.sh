#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(dirname "$0")"

source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
load_node_runtime

if [ "${1:-}" = "extract" ]; then
  shift
  node "$SCRIPT_DIR/lib/extract/parseFailedBuild.mjs" "$@"
else
  echo "Usage:
  bash skills/qa-wdio-fix-jobs/scripts/run.sh extract --console-file <path>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh --help" >&2
  exit 1
fi
