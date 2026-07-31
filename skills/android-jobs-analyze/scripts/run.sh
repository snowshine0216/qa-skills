#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
load_node_runtime

# The resume command is printed to stdout for the orchestrating agent.
exec node "$SCRIPT_DIR/orchestrate.mjs" "$@"
