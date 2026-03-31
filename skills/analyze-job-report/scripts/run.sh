#!/usr/bin/env bash
set -euo pipefail

export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

if [ -z "${1:-}" ]; then
  echo "Usage: run.sh <jenkins_job_url>" >&2
  exit 1
fi

if [ "${SPAWN_BRIDGE:-}" = "api" ]; then
  echo "[analyze-job-report] SPAWN_BRIDGE=api is not allowed in this skill. Use SPAWN_BRIDGE=orchestrator." >&2
  exit 1
fi

export SPAWN_BRIDGE="orchestrator"

node "$SCRIPT_DIR/analyze-job-report.mjs" "$@"
