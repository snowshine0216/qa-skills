#!/usr/bin/env bash
set -euo pipefail

export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

SCRIPT_DIR="$(dirname "$0")"

if [ "${1:-}" = "analyze" ]; then
  shift
  node "$SCRIPT_DIR/analyze.mjs" "$@"
else
  node "$SCRIPT_DIR/jenkins.mjs" "$@"
fi
