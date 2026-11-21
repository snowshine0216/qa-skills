#!/usr/bin/env bash
# The automation-review-hand agent's login step (SPEC-hand-check "Credentials"):
#   bash skills/automation-review/scripts/hand-login.sh <hand/secrets/<slug>.json> <element ref> [--session <name>]
# Types the password from the secrets file into the element with playwright-cli, so the password
# never appears in the agent's commands or transcript. It refuses (exit 1, nothing typed) a ref that is
# not an input of type password. All logic lives in lib/hand/login.mjs.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
if ! load_node_runtime; then
  printf '%s\n' 'hand-login: node runtime missing' >&2
  exit 2
fi
exec node "${SCRIPT_DIR}/lib/hand/login.mjs" "$@"
