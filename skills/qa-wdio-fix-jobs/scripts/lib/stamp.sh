# Best-effort session stamp and trace step records for qa-wdio-fix-jobs (stage 2 spec §4.1;
# SPEC-verify-areview-cost §4.3 capture 1). Sourced by run.sh.
# Never fails and never writes stdout: run.sh's stdout is machine-read JSON.
# Uses only bash builtins for paths, so a PATH without node is a silent no-op.
# shellcheck shell=bash

_QA_WDIO_FIX_STAMP_LIB="${BASH_SOURCE[0]%/*}"
QA_WDIO_FIX_STAMP_CLI="${_QA_WDIO_FIX_STAMP_LIB}/../../../../lib/run-receipt/stamp.mjs"
QA_WDIO_FIX_RUN_DIR_CLI="${_QA_WDIO_FIX_STAMP_LIB}/approved/runDirCli.mjs"

# Prints the run dir a subcommand works on, or nothing. --run-dir wins; otherwise --plan must be
# <run-dir>/work/fix_plan.json, the same derivation planAuthorization.mjs uses; otherwise an
# approved-draft --case resolves to the case's handoff/fix/<slug>/ through runDirCli.mjs, the
# verbs' own derivation. Never guesses.
qa_wdio_fix_run_dir() {
  local run_dir="" plan="" has_case="" arg prev=""
  for arg in "$@"; do
    case "${prev}" in
      --run-dir) run_dir="${arg}" ;;
      --plan) plan="${arg}" ;;
    esac
    case "${arg}" in
      --run-dir=*) run_dir="${arg#--run-dir=}" ;;
      --plan=*) plan="${arg#--plan=}" ;;
      --case) has_case=1 ;;
    esac
    prev="${arg}"
  done
  if [[ -n "${run_dir}" ]]; then printf '%s' "${run_dir}"; return 0; fi
  if [[ "${plan}" == */work/fix_plan.json ]]; then printf '%s' "${plan%/work/fix_plan.json}"; return 0; fi
  [[ -n "${has_case}" ]] || return 0
  command -v node >/dev/null 2>&1 || return 0
  node "${QA_WDIO_FIX_RUN_DIR_CLI}" "$@" 2>/dev/null || true
  return 0
}

# qa_wdio_fix_stamp <run-dir> <start|end>
qa_wdio_fix_stamp() {
  [[ -n "${1:-}" && -d "${1}" ]] || return 0
  command -v node >/dev/null 2>&1 || return 0
  node "${QA_WDIO_FIX_STAMP_CLI}" --skill qa-wdio-fix-jobs --run-dir "$1" --phase "$2" >/dev/null 2>&1 || true
  return 0
}

# qa_wdio_fix_trace <run-dir> <verb> <open|close|fail>: appends one stage record to
# <run-dir>/trace.jsonl, the shape defect-verify and automation-review write (stepsFromTrace reads it).
qa_wdio_fix_trace() {
  [[ -n "${1:-}" && -d "${1}" ]] || return 0
  command -v node >/dev/null 2>&1 || return 0
  node -e 'const [file, stage, lifecycle] = process.argv.slice(1)
const record = { schema_version: 1, kind: "stage", ts: new Date().toISOString(), stage, lifecycle }
require("fs").appendFileSync(file, JSON.stringify(record) + "\n")' \
    "$1/trace.jsonl" "$2" "$3" >/dev/null 2>&1 || true
  return 0
}

# qa_wdio_fix_stamped <run-dir> <verb> <command...>: stamps start, traces open, runs the command,
# traces close (exit 0) or fail, stamps end, and returns the command's own exit code.
qa_wdio_fix_stamped() {
  local run_dir="$1" verb="$2" status=0 lifecycle=close
  shift 2
  qa_wdio_fix_stamp "${run_dir}" start
  qa_wdio_fix_trace "${run_dir}" "${verb}" open
  "$@" || status=$?
  [[ "${status}" == 0 ]] || lifecycle=fail
  qa_wdio_fix_trace "${run_dir}" "${verb}" "${lifecycle}"
  qa_wdio_fix_stamp "${run_dir}" end
  return "${status}"
}
