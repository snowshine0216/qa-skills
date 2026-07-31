#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
load_node_runtime

# Pass all args to orchestrate.mjs
node "$SCRIPT_DIR/orchestrate.mjs" "$@"
