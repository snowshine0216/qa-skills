#!/usr/bin/env bash
# The automation-review-hand agent's setup step (SPEC-hand-check F1 shape (b)):
#   bash skills/automation-review/scripts/hand-setup.sh <hand/secrets/<slug>.json> <hand/<slug>/setup.json> [--cleanup]
# Runs the script's own REST setup (a recipe of the closed registry, e.g. custom-app.create) as the
# case's account and prints only { id, openUrl }; --cleanup deletes what the setup created. No
# password, token or cookie is printed or logged. All logic lives in lib/hand/setup/cli.mjs.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
if ! load_node_runtime; then
  printf '%s\n' 'hand-setup: node runtime missing' >&2
  exit 2
fi
exec node "${SCRIPT_DIR}/lib/hand/setup/cli.mjs" "$@"
