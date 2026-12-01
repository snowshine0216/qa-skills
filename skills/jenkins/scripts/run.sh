#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(dirname "$0")"
source "${SCRIPT_DIR}/../../../lib/freshness/minVersionGate.sh"
qa_skills_min_version_gate || exit 3

source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
load_node_runtime

if [ "${1:-}" = "analyze" ]; then
  shift
  node "$SCRIPT_DIR/analyze.mjs" "$@"
else
  node "$SCRIPT_DIR/jenkins.mjs" "$@"
fi
