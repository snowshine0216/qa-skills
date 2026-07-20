#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# #374: --help must not pay for the environment it never uses. Sourcing nvm costs
# ~0.38s (≈100% of a --help invocation) and the helpers below can abort under
# `set -e` when config is unresolvable, so a pure-bash usage heredoc is answered
# here, before any of it. Guarded by tests/bash/run-sh-help-no-nvm.bats.
usage() {
  cat <<'EOF'
Usage:
  bash skills/qa-plan-gap-miner/scripts/run.sh <ISSUE_KEY>
  bash skills/qa-plan-gap-miner/scripts/run.sh <ISSUE_KEY> --resume
  bash skills/qa-plan-gap-miner/scripts/run.sh --backfill <file>
  bash skills/qa-plan-gap-miner/scripts/run.sh --compare-plans <plan_a> <plan_b>
  bash skills/qa-plan-gap-miner/scripts/run.sh --compare-plans <plan_a> <plan_b> --resume

Options:
  --resume          re-use partial state from a prior run
  --backfill        path to a text file with one issue key per line; '#' comments and blank lines tolerated
  --compare-plans   compare two QA plans; plan A is under test, plan B is the reference
                    output goes to output/qa-plan-gap-miner/compare/<labelA>__vs__<labelB>/

Env (advanced):
  SUBAGENT_RUNTIME           copilot (default) | claude
  SPAWN_BRIDGE               orchestrator (required for production)
  GAP_MINER_REPO_ROOT        (testing hook; do not set in production)
EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage; exit 0
fi
export NVM_DIR="$HOME/.nvm"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"


# Forward to Node dispatcher — argv parsing + validation lives there for testability
node "${SCRIPT_DIR}/runPhase.mjs" "$@"
