#!/usr/bin/env bash
# defect-verify: Ready For Validation verify queue (list, apply).
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  cat <<'EOF'
Usage: bash skills/defect-verify/scripts/run.sh <verb> [options]

  list    [--json]                                        Ready For Validation defects, oldest update first
  apply   <KEY> --verdict pass|failed|blocked [--confirmed]
          Print the plan (exit 4) or, with --confirmed, add the ai-verify label (pass also closes)

Exit: 0 ok, 1 usage/config, 3 Jira failure, 4 plan printed and not applied.
EOF
}

case "${1:-}" in
  -h | --help | help) usage; exit 0 ;;
  "") usage >&2; exit 1 ;;
esac

verb="$1"; shift
case "$verb" in
  list | apply)
    source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
    load_node_runtime
    exec node "${SCRIPT_DIR}/verify.mjs" "$verb" "$@" ;;
  *) usage >&2; exit 1 ;;
esac
