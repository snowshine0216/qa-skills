#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export NVM_DIR="$HOME/.nvm"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

usage() {
  cat <<'EOF'
Usage:
  bash skills/qa-plan-gap-miner/scripts/run.sh <ISSUE_KEY>
  bash skills/qa-plan-gap-miner/scripts/run.sh <ISSUE_KEY> --resume
  bash skills/qa-plan-gap-miner/scripts/run.sh --backfill <file>

Options:
  --resume    re-use partial state from a prior run (per-feature only)
  --backfill  path to a text file with one issue key per line; '#' comments and blank lines tolerated

Env (advanced):
  SUBAGENT_RUNTIME           copilot (default) | claude
  SPAWN_BRIDGE               orchestrator (required for production)
  GAP_MINER_REPO_ROOT        (testing hook; do not set in production)
EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage; exit 0
fi

# Forward to Node dispatcher — argv parsing + validation lives there for testability
node "${SCRIPT_DIR}/runPhase.mjs" "$@"
