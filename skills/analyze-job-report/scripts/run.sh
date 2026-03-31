#!/usr/bin/env bash
set -euo pipefail

export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

if [ -z "${1:-}" ]; then
  echo "Usage: run.sh <jenkins_job_url> [--base-url <url>]" >&2
  exit 1
fi

if [ "${SPAWN_BRIDGE:-}" = "api" ]; then
  echo "[analyze-job-report] SPAWN_BRIDGE=api is not allowed in this skill. Use SPAWN_BRIDGE=orchestrator." >&2
  exit 1
fi

export SPAWN_BRIDGE="orchestrator"

# Parse optional --base-url flag
JOB_URL="$1"
shift
while [[ $# -gt 0 ]]; do
  case "$1" in
    --base-url)
      export BASE_URL="$2"
      shift 2
      ;;
    *)
      echo "Unknown argument: $1" >&2
      exit 1
      ;;
  esac
done

node "$SCRIPT_DIR/analyze-job-report.mjs" "$JOB_URL"
