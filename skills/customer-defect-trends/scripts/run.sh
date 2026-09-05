#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
load_node_runtime

node "${SCRIPT_DIR}/cli.mjs" "$@"
