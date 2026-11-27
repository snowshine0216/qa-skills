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

# qa_wdio_fix_refuse <message>: run.sh's usage refusal for the verbs below, one JSON line on stdout, exit 1.
qa_wdio_fix_refuse() {
  local message="${1//\\/\\\\}"
  printf '{"ok":false,"errors":["%s"]}\n' "${message//\"/\\\"}"
  return 1
}

# qa_wdio_fix_begin <run-dir>: `run.sh begin --run-dir <dir>`, the first command of a direct run. Stamps the
# session start, so the agent's work before the first stamped verb (extract, diagnose, plan) is inside the
# session window the wdio_fix_run record prices. No trace stage. One JSON line; exit 1 without a run dir.
qa_wdio_fix_begin() {
  local run_dir="${1:-}"
  [[ -n "${run_dir}" ]] || { qa_wdio_fix_refuse "Usage: begin --run-dir <run-dir>"; return 1; }
  [[ -d "${run_dir}" ]] || { qa_wdio_fix_refuse "run dir not found: ${run_dir}"; return 1; }
  qa_wdio_fix_stamp "${run_dir}" start
  local shown="${run_dir//\\/\\\\}"
  printf '{"ok":true,"runDir":"%s"}\n' "${shown//\"/\\\"}"
}

# qa_wdio_fix_plan_review <open|close> <run-dir>: `run.sh plan-review open|close --run-dir <dir>`. open at the
# halt for plan/reuse or assertion approval, close right after the approval is recorded in work/fix_plan.json.
# Traces the `plan-review` gate stage (the wdio_fix_run gate clock) and stamps the session start and end.
qa_wdio_fix_plan_review() {
  local lifecycle="${1:-}" run_dir="${2:-}"
  [[ "${lifecycle}" == open || "${lifecycle}" == close ]] || { qa_wdio_fix_refuse "Usage: plan-review open|close --run-dir <run-dir>"; return 1; }
  [[ -n "${run_dir}" ]] || { qa_wdio_fix_refuse "Usage: plan-review open|close --run-dir <run-dir>"; return 1; }
  [[ -d "${run_dir}" ]] || { qa_wdio_fix_refuse "run dir not found: ${run_dir}"; return 1; }
  qa_wdio_fix_stamp "${run_dir}" start
  qa_wdio_fix_trace "${run_dir}" plan-review "${lifecycle}"
  qa_wdio_fix_stamp "${run_dir}" end
  printf '{"ok":true,"stage":"plan-review","lifecycle":"%s"}\n' "${lifecycle}"
}

# qa_wdio_fix_metrics_quiet <run-dir>: after record-pr, writes the wdio_fix_run records (best effort). Never
# fails and never writes stdout; at most one {"warning"} line on stderr.
qa_wdio_fix_metrics_quiet() {
  [[ -n "${1:-}" && -d "${1}" ]] || return 0
  command -v node >/dev/null 2>&1 || return 0
  node "${_QA_WDIO_FIX_STAMP_LIB}/metrics/metricsCommand.mjs" --run-dir "$1" --quiet >/dev/null || true
  return 0
}
