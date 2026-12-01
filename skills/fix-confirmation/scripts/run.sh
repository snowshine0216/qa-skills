#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../../../lib/freshness/minVersionGate.sh"
qa_skills_min_version_gate || exit 3
source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
if ! load_node_runtime; then
  printf '%s\n' '{"apiVersion":"q4-workflow/v1","exitCode":2,"lifecycle":"not-started","verdict":null,"review":{"state":"pending"},"save":{"status":"not-saved","verified":false},"error":"NODE_DEPENDENCY_MISSING"}'
  exit 2
fi
exec node "$SCRIPT_DIR/run.mjs" "$@"
