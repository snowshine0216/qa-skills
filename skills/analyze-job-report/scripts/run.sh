#!/usr/bin/env bash
set -euo pipefail

export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"

if [ -z "${1:-}" ]; then
  echo "Usage: run.sh <jenkins_job_url>" >&2
  exit 1
fi

node "$SCRIPT_DIR/analyze-job-report.mjs" "$@"
