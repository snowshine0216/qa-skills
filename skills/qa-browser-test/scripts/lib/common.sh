#!/usr/bin/env bash

COMMON_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_ROOT="$(cd "${COMMON_DIR}/../.." && pwd)"
REPO_ROOT="$(cd "${SKILL_ROOT}/../.." && pwd)"

# Output directory: all artifacts under output/qa-browser-test/<run-id>/
RUNS_ROOT="${REPO_ROOT}/output/qa-browser-test"

run_dir() {
  printf '%s\n' "${RUNS_ROOT}/$1"
}

log_info() {
  printf '[%s] INFO  %s\n' "$(date +"%Y-%m-%dT%H:%M:%S")" "$*"
}

log_error() {
  printf '[%s] ERROR %s\n' "$(date +"%Y-%m-%dT%H:%M:%S")" "$*" >&2
}
