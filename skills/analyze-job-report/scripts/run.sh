#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

if [ -z "${1:-}" ]; then
  echo "Usage: run.sh <jenkins_job_url> [--base-url <url>]" >&2
  exit 1
fi

# Usage errors above never start node, so they must not load a runtime (~9s
# of wall clock under load). See lib/bash/nodeRuntime.sh.
source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
load_node_runtime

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
