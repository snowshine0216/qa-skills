#!/usr/bin/env bash
# build-inclusion: prove a merged PR is in the env/app before verifying it.
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../../../lib/freshness/minVersionGate.sh"
qa_skills_min_version_gate || exit 3

usage() {
  cat <<'EOF'
Usage: bash skills/build-inclusion/scripts/run.sh <verb> [options]

  find    --pr <github-pr-url> [--pr ...] [--branch <branch>] [--json]
  check   --pr <github-pr-url> [--pr ...] [--key <ISSUE-KEY>]
          --env <SLOT> | --container <version>
          [--ios-app <path> | --ios-device <name|udid>] [--branch m2021] [--json]
  upgrade --env <SLOT> --version <container-version|latest> [--branch m2021] [--allow-upgrade]

Exit: 0 decision made, 1 usage/config, 3 evidence read failed, 4 upgrade not allowed (plan printed).
EOF
}

case "${1:-}" in
  -h | --help | help) usage; exit 0 ;;
  "") usage >&2; exit 1 ;;
esac

source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
load_node_runtime

exec node "${SCRIPT_DIR}/cli.mjs" "$@"
