#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# --help is answered by bash alone (no node runtime needed).
if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  cat <<'USAGE'
automation-review: review a Jenkins view's failed WDIO jobs.

  bash skills/automation-review/scripts/run.sh run --profile <id> [--date YYYY-MM-DD] [--dry-run]
  bash skills/automation-review/scripts/run.sh --help

Profiles: skills/automation-review/profiles/<id>.json (afternoon, reporteditor).
Output: one JSON line (apiVersion automation-review/v1). Run folder:
  <primary checkout>/output/automation-review/<profile>/<reviewDate>[-n]/  (QA_SKILLS_MAIN_ROOT overrides)
Exit codes: 0 ok, 1 usage or validation, 2 environment (network, lock held).
USAGE
  exit 0
fi

source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
if ! load_node_runtime; then
  printf '%s\n' '{"apiVersion":"automation-review/v1","exitCode":2,"error":"NODE_DEPENDENCY_MISSING"}'
  exit 2
fi
exec node "$SCRIPT_DIR/run.mjs" "$@"
