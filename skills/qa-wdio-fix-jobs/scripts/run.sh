#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(dirname "$0")"

source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
load_node_runtime

case "${1:-}" in
  extract)
    shift
    node "$SCRIPT_DIR/lib/extract/parseFailedBuild.mjs" "$@"
    ;;
  validate)
    shift
    node "$SCRIPT_DIR/lib/validation/validateSpecs.mjs" "$@"
    ;;
  hook)
    shift
    node "$SCRIPT_DIR/lib/validation/hookCommand.mjs" "$@"
    ;;
  scan)
    shift
    node "$SCRIPT_DIR/lib/scan/scanCommand.mjs" "$@"
    ;;
  record)
    shift
    node "$SCRIPT_DIR/../../qa-progress/scripts/run.mjs" record --owner qa-wdio-fix-jobs "$@"
    ;;
  *)
    echo "Usage:
  bash skills/qa-wdio-fix-jobs/scripts/run.sh extract --console-file <path>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh validate --worktree <path> --spec <path> [--spec <path>...] --reuse-evidence <path> --plan <path>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh hook status|install --worktree <path>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh scan --worktree <web-dossier-path> --base <ref>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh record --input <event.json> [--fixture-root <temp store>]
  bash skills/qa-wdio-fix-jobs/scripts/run.sh --help" >&2
    exit 1
    ;;
esac
