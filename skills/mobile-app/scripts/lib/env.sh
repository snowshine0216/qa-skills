#!/usr/bin/env bash
# Shared I/O boundary for the mobile-app scripts: repo root, .env, tool paths.
# Sourced by ios.sh and android.sh after they set SCRIPT_DIR.

CODE_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"
# shellcheck source=/dev/null
. "${CODE_ROOT}/lib/run-trace/mainRoot.sh"
# shellcheck source=/dev/null
. "${SCRIPT_DIR}/lib/helpers.sh"
REPO_ROOT="${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "${SCRIPT_DIR}")}"
BUILDS_ROOT="${REPO_ROOT}/output/mobile-builds"

if [ -f "${REPO_ROOT}/.env" ]; then
  set -a
  # shellcheck source=/dev/null
  . "${REPO_ROOT}/.env"
  set +a
fi

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
info() { printf '%s\n' "$*" >&2; }
