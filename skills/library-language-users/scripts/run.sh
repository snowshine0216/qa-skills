#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Load skill-local .env (host + credentials) if present
if [ -f "$SCRIPT_DIR/../.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$SCRIPT_DIR/../.env"
  set +a
fi

# Lab environments use a self-signed cert. Opt in (in .env) to disable TLS verification
# for this process only — never hard-code this for production hosts.
if [ "${LIB_INSECURE_TLS:-}" = "1" ]; then
  export NODE_TLS_REJECT_UNAUTHORIZED=0
fi

# Source nvm so the project Node version is used
export NVM_DIR="$HOME/.nvm"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"

node "$SCRIPT_DIR/run.mjs" "$@"
