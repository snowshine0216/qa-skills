#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
load_node_runtime

node "${SCRIPT_DIR}/run-full-summary.mjs" "$@"
