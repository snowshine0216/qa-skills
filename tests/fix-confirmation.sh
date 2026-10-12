#!/usr/bin/env bash
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="$REPO_ROOT/skills/fix-confirmation/scripts/run.sh"
set +e
usage_output="$(bash "$SCRIPT" --unknown)"
usage_status=$?
dependency_output="$(NVM_DIR="$REPO_ROOT/nonexistent-test-nvm" PATH=/usr/bin:/bin /bin/bash "$SCRIPT" --unknown)"
dependency_status=$?
set -e
[[ "$usage_status" -eq 1 && "$usage_output" == *'"exitCode":1'* ]]
[[ "$dependency_status" -eq 2 && "$dependency_output" == *'"error":"NODE_DEPENDENCY_MISSING"'* ]]
printf '%s\n' '2 shell assertions passed: usage and missing-node status'
