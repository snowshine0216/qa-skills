#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(dirname "$0")"
source "${SCRIPT_DIR}/../../../lib/freshness/minVersionGate.sh"
qa_skills_min_version_gate || exit 3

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
    # approved-draft (ADR 0055): `validate --mode approved-draft --case <caseId>`, everything derived from the case.
    if [[ " $* " == *" --mode approved-draft "* ]]; then
      qa_wdio_fix_stamped "$(qa_wdio_fix_run_dir "$@")" validate node "$SCRIPT_DIR/lib/approved/validateCommand.mjs" "$@"
    else
      qa_wdio_fix_stamped "$(qa_wdio_fix_run_dir "$@")" validate node "$SCRIPT_DIR/lib/validation/validateSpecs.mjs" "$@"
    fi
    ;;
  hook)
    shift
    node "$SCRIPT_DIR/lib/validation/hookCommand.mjs" "$@"
    ;;
  scan)
    shift
    qa_wdio_fix_stamped "$(qa_wdio_fix_run_dir "$@")" scan node "$SCRIPT_DIR/lib/scan/scanCommand.mjs" "$@"
    ;;
  pr-body)
    shift
    qa_wdio_fix_stamped "$(qa_wdio_fix_run_dir "$@")" pr-body node "$SCRIPT_DIR/lib/pr/prBodyCommand.mjs" "$@"
    ;;
  record-pr)
    shift
    pr_status=0
    qa_wdio_fix_stamped "$(qa_wdio_fix_run_dir "$@")" record-pr node "$SCRIPT_DIR/lib/pr/recordPrCommand.mjs" "$@" || pr_status=$?
    [[ "${pr_status}" != 0 ]] || qa_wdio_fix_metrics_quiet "$(qa_wdio_fix_run_dir "$@")"
    exit "${pr_status}"
    ;;
  begin)
    shift
    qa_wdio_fix_begin "$(qa_wdio_fix_run_dir "$@")"
    ;;
  plan-review)
    shift
    lifecycle="${1:-}"
    shift || true
    qa_wdio_fix_plan_review "${lifecycle}" "$(qa_wdio_fix_run_dir "$@")"
    ;;
  metrics)
    shift
    node "$SCRIPT_DIR/lib/metrics/metricsCommand.mjs" "$@"
    ;;
  # approved-draft mode (ADR 0055): run by automation-review's scheduler only; each verb takes --mode approved-draft --case <caseId>.
  candidate)
    shift
    qa_wdio_fix_stamped "$(qa_wdio_fix_run_dir "$@")" candidate node "$SCRIPT_DIR/lib/approved/candidateCommand.mjs" "$@"
    ;;
  worktree)
    shift
    qa_wdio_fix_stamped "$(qa_wdio_fix_run_dir "$@")" worktree node "$SCRIPT_DIR/lib/approved/worktreeCommand.mjs" "$@"
    ;;
  publish)
    shift
    qa_wdio_fix_stamped "$(qa_wdio_fix_run_dir "$@")" publish node "$SCRIPT_DIR/lib/approved/publishCommand.mjs" "$@"
    ;;
  local-run)
    shift
    qa_wdio_fix_stamped "$(qa_wdio_fix_run_dir "$@")" local-run node "$SCRIPT_DIR/lib/approved/localRunCommand.mjs" "$@"
    ;;
  *)
    echo "Usage:
  bash skills/qa-wdio-fix-jobs/scripts/run.sh begin --run-dir <run-dir>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh extract --console-file <path>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh validate --worktree <path> --spec <path> [--spec <path>...] --reuse-evidence <path> --plan <path>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh hook status|install --worktree <path>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh scan --worktree <web-dossier-path> --base <ref> [--run-dir <run-dir>]
  bash skills/qa-wdio-fix-jobs/scripts/run.sh pr-body --run-dir <run-dir> --job <job> --build <n> --scan <run-dir>/work/safety_scan.json [--body <PR.md>] [--tc-fixed <id>]... [--tc-not-fixed <id>=<reason>]... [--jenkins <url>]... [--jira <key>]
  bash skills/qa-wdio-fix-jobs/scripts/run.sh plan-review open|close --run-dir <run-dir>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh record-pr --run-dir <run-dir> --url <https://github.com/<org>/<repo>/pull/<n>>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh metrics --run-dir <run-dir> [--dry-run]
  bash skills/qa-wdio-fix-jobs/scripts/run.sh worktree|validate|candidate|local-run|publish --mode approved-draft --case <caseId>
  bash skills/qa-wdio-fix-jobs/scripts/run.sh --help" >&2
    exit 1
    ;;
esac
