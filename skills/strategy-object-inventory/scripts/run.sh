#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export NVM_DIR="$HOME/.nvm"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  node "${SCRIPT_DIR}/cli.mjs" 2>&1 | sed -n '1,8p' || true
  exit 0
fi

# Forward to the Node CLI — argv parsing + verb dispatch live there for testability.
node "${SCRIPT_DIR}/cli.mjs" "$@"
