#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(dirname "$0")"

source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
source "${SCRIPT_DIR}/lib/stamp.sh"
load_node_runtime

case "${1:-}" in
  extract)
    shift
    node "$SCRIPT_DIR/lib/extract/parseFailedBuild.mjs" "$@"
    ;;
  validate)
    shift
    qa_wdio_fix_stamped "$(qa_wdio_fix_run_dir "$@")" node "$SCRIPT_DIR/lib/validation/validateSpecs.mjs" "$@"
    ;;
  hook)
    shift
    node "$SCRIPT_DIR/lib/validation/hookCommand.mjs" "$@"
    ;;
  scan)
    shift
    node "$SCRIPT_DIR/lib/scan/scanCommand.mjs" "$@"
    ;;
  pr-body)
    shift
    qa_wdio_fix_stamped "$(qa_wdio_fix_run_dir "$@")" node "$SCRIPT_DIR/lib/pr/prBodyCommand.mjs" "$@"
    ;;
  # approved-draft mode (ADR 0055): automation-review session D only; each verb requires --mode approved-draft.
  candidate)
    shift
    qa_wdio_fix_stamped "$(qa_wdio_fix_run_dir "$@")" node "$SCRIPT_DIR/lib/approved/candidateCommand.mjs" "$@"
    ;;
  worktree)
    shift
    node "$SCRIPT_DIR/lib/approved/worktreeCommand.mjs" "$@"
    ;;
  publish)
    shift
    qa_wdio_fix_stamped "$(qa_wdio_fix_run_dir "$@")" node "$SCRIPT_DIR/lib/approved/publishCommand.mjs" "$@"
    ;;
  local-run)
    shift
    qa_wdio_fix_stamped "$(qa_wdio_fix_run_dir "$@")" node "$SCRIPT_DIR/lib/approved/localRunCommand.mjs" "$@"
    ;;
  *)
    echo "Usage:
  bash skills/qa-wdio-fix-jobs/scripts/run.sh extract --console-file <path>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh validate --worktree <path> --spec <path> [--spec <path>...] --reuse-evidence <path> --plan <path> [--mode approved-draft]
  bash skills/qa-wdio-fix-jobs/scripts/run.sh hook status|install --worktree <path>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh scan --worktree <web-dossier-path> --base <ref>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh pr-body --run-dir <run-dir> --job <job> --build <n> --scan <run-dir>/work/safety_scan.json [--body <PR.md>] [--tc-fixed <id>]... [--tc-not-fixed <id>=<reason>]... [--jenkins <url>]... [--jira <key>]
  bash skills/qa-wdio-fix-jobs/scripts/run.sh worktree --mode approved-draft --repo <web-dossier> --base <branch> --branch areview/<profile>/<tc> --path <dest>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh candidate --mode approved-draft --run-dir <dir> --worktree <path> --base <ref>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh local-run --mode approved-draft --run-dir <dir> --worktree <path> --base-url <url> --tester <user>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh publish --mode approved-draft --run-dir <dir> --worktree <path> --base <ref> --branch areview/<profile>/<tc> --ci <label> --job <job>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh --help" >&2
    exit 1
    ;;
esac
