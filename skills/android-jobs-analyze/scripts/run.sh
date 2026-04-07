#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Load nvm if available
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

# Force orchestrator mode — resume command is printed to stdout for the orchestrator
export SPAWN_BRIDGE=orchestrator

exec node "$SCRIPT_DIR/orchestrate.mjs" "$@"
