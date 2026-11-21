#!/usr/bin/env bash
# The automation-review-hand agent's setup step (SPEC-hand-check F1 shape (b)):
#   bash skills/automation-review/scripts/hand-setup.sh <hand/secrets/<slug>.json> <hand/<slug>/setup.json> [--cleanup]
# Runs the script's own REST setup (a recipe of the closed registry, e.g. custom-app.create) as the
# account the script's setup call passes (secrets setupAccount, F1d; else the case's account) and
# prints only { id, openUrl }; --cleanup deletes what the setup created. No user, password, token or
# cookie is printed or logged (the log names the account only as 'setup account' | 'case account').
# Security audit H1: setup.json must be byte for byte the file `hand` wrote (its sha256 is pinned in the
# 0600 secrets file; anything else is refused, exit 1, nothing sent), baseUrl / proxy / specFiles /
# testRepo come from that pin, and --cleanup deletes only the ids this check's setup recorded in
# hand/secrets/<slug>.ids.json. On macOS the body module runs under sandbox-exec (no network, no
# home reads but its own copy, lodash and node; never hand/secrets); without it, a warning on stderr.
# All logic lives in lib/hand/setup/cli.mjs (files.mjs: the checks; bodySandbox.mjs: the sandbox).
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
if ! load_node_runtime; then
  printf '%s\n' 'hand-setup: node runtime missing' >&2
  exit 2
fi
exec node "${SCRIPT_DIR}/lib/hand/setup/cli.mjs" "$@"
