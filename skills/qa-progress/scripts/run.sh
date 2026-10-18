#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
if ! load_node_runtime; then
  printf '%s\n' '{"apiVersion":"qa-progress/v1","exitCode":2,"error":"NODE_DEPENDENCY_MISSING","save":{"status":"not-saved"}}'
  exit 2
fi
exec node "$SCRIPT_DIR/run.mjs" "$@"
