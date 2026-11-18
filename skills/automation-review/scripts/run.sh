#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# --help is answered by bash alone (no node runtime needed).
if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  cat <<'USAGE'
automation-review: review a Jenkins view's failed WDIO jobs.

  bash skills/automation-review/scripts/run.sh run --profile <id> [--date YYYY-MM-DD] [--dry-run] [--no-judge]
  bash skills/automation-review/scripts/run.sh resume --run <run folder> [--finalize]
  bash skills/automation-review/scripts/run.sh known list
  bash skills/automation-review/scripts/run.sh known seed --from <grok summary.json>
  bash skills/automation-review/scripts/run.sh known activate <K-dddd> [--from-case <caseId> | --any-failure]
  bash skills/automation-review/scripts/run.sh known retire <K-dddd>
  bash skills/automation-review/scripts/run.sh known add --from-case <caseId> --reason jira|wont-fix|acceptable|baseline-refresh-suite \
      [--jira KEY] [--review-by YYYY-MM-DD] [--note "<text>"]
  bash skills/automation-review/scripts/run.sh --help

Profiles: skills/automation-review/profiles/<id>.json (afternoon, reporteditor).
With cases pending after the rules, `run` writes judgment/manifest.json, stops at awaiting-judgment
and prints SPAWN_MANIFEST: <path> and RESUME: <command> after the JSON line; dispatch the manifest,
then run the RESUME command. resume validates the outputs: a missing or invalid one gets one repair
round (SPAWN_MANIFEST: + RESUME: again), then guardrails, decisions and the render. --no-judge
renders at once, pending cases as NOT ASSESSED.
Output: one JSON line (apiVersion automation-review/v1). Run folder:
  <primary checkout>/output/automation-review/<profile>/<reviewDate>[-n]/  (QA_SKILLS_MAIN_ROOT overrides)
Known-issue registry: <primary checkout>/output/automation-review/registry/known-issues.json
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
