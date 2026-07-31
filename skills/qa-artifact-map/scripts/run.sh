#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# --help must not pay for the environment it never uses (mirrors
# skills/qa-plan-gap-miner/scripts/run.sh) — sourcing nvm costs real time and
# the helpers below can abort under `set -e` when config is unresolvable, so a
# pure-bash usage heredoc is answered here, before any of it.
usage() {
  cat <<'EOF'
Usage:
  bash skills/qa-artifact-map/scripts/run.sh <OUTPUT_FOLDER>
  bash skills/qa-artifact-map/scripts/run.sh <OUTPUT_FOLDER> --target <name>
  bash skills/qa-artifact-map/scripts/run.sh <OUTPUT_FOLDER> --no-summary

Arguments:
  <OUTPUT_FOLDER>   path (relative or absolute) to a skill's output folder to map,
                     e.g. output/qa-plan-orchestrator/<KEY> or output/qa-browser-test/<RUN_ID>

Options:
  --target <name>   force the target config instead of auto-detecting it from the path
                     (known targets: qa-plan-orchestrator, qa-browser-test)
  --no-summary      stop after the deterministic render; never dispatch the
                     narrative summarizer subagent, never write a run-state sidecar

Every invocation always re-runs the deterministic pipeline (walk -> classify ->
status -> summary -> legend -> render) and (re-)writes
artifact_map_<issue-key>.xlsx directly into <OUTPUT_FOLDER>. Without
--no-summary: if the narrative sidecar (.qa-artifact-map-narrative.json,
written by the qa-artifact-map-summarizer subagent) already exists in
<OUTPUT_FOLDER>, it is merged into the re-rendered workbook; otherwise the
summarizer is dispatched via a SPAWN_MANIFEST and the run-state sidecar
(.qa-artifact-map-run.json) is marked manifest_emitted.

Env (advanced):
  SUBAGENT_RUNTIME           copilot (default) | claude
  QA_ARTIFACT_MAP_REPO_ROOT  (testing hook; do not set in production)
EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage; exit 0
fi
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
load_node_runtime

# Forward to Node dispatcher — argv parsing + validation lives there for testability
node "${SCRIPT_DIR}/runPhase.mjs" "$@"
