# Best-effort session stamp for qa-wdio-fix-jobs (stage 2 spec §4.1). Sourced by run.sh.
# Never fails and never writes stdout: run.sh's stdout is machine-read JSON.
# Uses only bash builtins for paths, so a PATH without node is a silent no-op.
# shellcheck shell=bash

_QA_WDIO_FIX_STAMP_LIB="${BASH_SOURCE[0]%/*}"
QA_WDIO_FIX_STAMP_CLI="${_QA_WDIO_FIX_STAMP_LIB}/../../../../lib/run-receipt/stamp.mjs"

# Prints the run dir a subcommand works on, or nothing. --run-dir wins; otherwise --plan must be
# <run-dir>/work/fix_plan.json, the same derivation planAuthorization.mjs uses. Never guesses.
qa_wdio_fix_run_dir() {
  local run_dir="" plan="" arg prev=""
  for arg in "$@"; do
    case "${prev}" in
      --run-dir) run_dir="${arg}" ;;
      --plan) plan="${arg}" ;;
    esac
    case "${arg}" in
      --run-dir=*) run_dir="${arg#--run-dir=}" ;;
      --plan=*) plan="${arg#--plan=}" ;;
    esac
    prev="${arg}"
  done
  if [[ -n "${run_dir}" ]]; then printf '%s' "${run_dir}"; return 0; fi
  if [[ "${plan}" == */work/fix_plan.json ]]; then printf '%s' "${plan%/work/fix_plan.json}"; fi
  return 0
}

# qa_wdio_fix_stamp <run-dir> <start|end>
qa_wdio_fix_stamp() {
  [[ -n "${1:-}" && -d "${1}" ]] || return 0
  command -v node >/dev/null 2>&1 || return 0
  node "${QA_WDIO_FIX_STAMP_CLI}" --skill qa-wdio-fix-jobs --run-dir "$1" --phase "$2" >/dev/null 2>&1 || true
  return 0
}

# qa_wdio_fix_stamped <run-dir> <command...>: stamps start, runs the command, stamps end, and
# returns the command's own exit code.
qa_wdio_fix_stamped() {
  local run_dir="$1" status=0
  shift
  qa_wdio_fix_stamp "${run_dir}" start
  "$@" || status=$?
  qa_wdio_fix_stamp "${run_dir}" end
  return "${status}"
}
