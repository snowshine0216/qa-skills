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
if [ "$usage_status" -ne 1 ]; then
  printf '%s\n' 'FAIL: expected usage exit 1' >&2
  exit 1
fi
case "$usage_output" in
  *'"exitCode":1,'*|*'"exitCode":1}'*) ;;
  *) printf '%s\n' 'FAIL: expected usage JSON exitCode 1' >&2; exit 1 ;;
esac
if [ "$dependency_status" -ne 2 ]; then
  printf '%s\n' 'FAIL: expected missing-node exit 2' >&2
  exit 1
fi
case "$dependency_output" in
  *'"error":"NODE_DEPENDENCY_MISSING"'*) ;;
  *) printf '%s\n' 'FAIL: expected NODE_DEPENDENCY_MISSING' >&2; exit 1 ;;
esac
printf '%s\n' '2 shell assertions passed: usage and missing-node status'
