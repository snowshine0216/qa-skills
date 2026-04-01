#!/usr/bin/env bash
set -euo pipefail

export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Validate SPAWN_BRIDGE
if [ "${SPAWN_BRIDGE:-}" = "api" ]; then
  echo "[ci-batch-report] SPAWN_BRIDGE=api is not allowed. Use SPAWN_BRIDGE=orchestrator." >&2
  exit 1
fi
export SPAWN_BRIDGE="orchestrator"

# Pass all args to orchestrate.mjs
node "$SCRIPT_DIR/orchestrate.mjs" "$@"
