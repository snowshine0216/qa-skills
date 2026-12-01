#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../../../lib/freshness/minVersionGate.sh"
qa_skills_min_version_gate || exit 3
source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
load_node_runtime

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  node "${SCRIPT_DIR}/cli.mjs" 2>&1 | sed -n '1,8p' || true
  exit 0
fi

# Forward to the Node CLI — argv parsing + verb dispatch live there for testability.
node "${SCRIPT_DIR}/cli.mjs" "$@"
