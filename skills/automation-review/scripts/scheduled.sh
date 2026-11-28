#!/usr/bin/env bash
# automation-review scheduled launcher (T24, ADR 0054; SPEC-scheduler "Headless sessions").
#
#   scheduled.sh <profile> [--force] [--trigger grok-bot|terminal] [--test-seams]
#
# The automation-review Grok bot runs this script hourly per profile with --trigger grok-bot
# (skills/automation-review/scheduled/grok-bot.md; SPEC-scheduler F2, ADR 0054 amendment); the weekday
# slots come from the due gate. A run from a terminal is --trigger terminal (the default). It is the ONLY place in
# the repository that starts the agent CLI (lib/tests/agentLauncherPin.test.mjs pins that), and it
# starts it only as the TOP-LEVEL orchestrator session, never as a stand-in for a subagent: the
# session dispatches subagents itself through the Agent tool, and the skill's scripts still only write
# manifests and stop. Explicit, never detected: the binary is `claude` on PATH or the run is a logged
# skip (exit 2, never a fallback to anything else); the model and the tool allow-list come from the
# profile (schedule.model, schedule.tools) and are passed as flags; the effort is fixed per session (SESSION_EFFORT).
#
# Steps: refuse inside an agent session (with --trigger grok-bot, GROK_SESSION_ID alone is accepted: the
# Grok fire is a trigger that runs this one command, not an orchestrator; every GROK_* variable is then
# removed before anything else starts) → per-profile lock → gate (run.sh schedule due) → binary check
# → session A (review: run → judge/synth → resume → handed-off; 90 min) → session B (hand check, only
# when A left the run at handed-off; 120 min) → session C (file the approved tickets, SPEC-actions F4: only
# when the gate's fileReady lists cases; 30 min) → session D (one approved script fix per session, SPEC-actions
# F5 / ADR 0055: once per case of the gate's fixReady, oldest approval first, at most MAX_FIXES (3) per fire)
# → one schedule-log line per session or skip.
# The agent writes, the scheduler acts (SPEC-actions "Clarified in F5"): sessions C and D have no shell; this script
# runs their deterministic halves through scheduled.mjs with every argument derived from the case: after C,
# finish-file (run.sh file per pre-session fileReady case); for D, prepare-fix (the fresh worktree) before the
# session (agent part: TIMEOUT_D, 60 min) and finish-fix after it (validate → candidate → local-run → publish →
# fix-record; TIMEOUT_D_CHAIN, 90 min, killed → settle-fix records failed). A case left without a result is
# recorded failed and counts as a failure of the fire. The D session and its chain see AUTOMATION_REVIEW_SESSION_CASE. A run of the
# slot already at handed-off (an earlier B failed; gate phase 'hand') gets session B only. Session C also
# runs on a fire that is not due (or disabled), after A / B failed or stopped short, and after a
# no-playwright-cli skip: filing an approved case does not depend on today's review; session D likewise, after C.
# The exit code is the first failure of the chain, else C's, else the first D's. The fire's lock holds while the
# fixes run (a later fire logs lock-held). A not-due fire with nothing ready stays a fire-log line. Every line
# carries the trigger; a not-due skip goes to the profile's quiet fire log (logs/sessions/<profile>-fires.jsonl),
# not to schedule-log.jsonl, so hourly fires do not bury the slot lines.
# Each session's saved JSON then goes to `run.sh metrics session` (SPEC-areview-scheduled, T33): A and B with the run
# the session left (B has no case: the run's review_run), C with the first ready case's run, D with its case after
# finish-fix / settle-fix (which build its script_fix record). Best effort: a metrics failure is one stderr line and
# never changes the chain's flow or exit code; no run id or an empty JSON is no call.
# Every computed value (prompt, model, tools, log line) comes from scripts/scheduled.mjs.
#
# Exit: 0 chain finished or a normal skip (not-due, disabled, lock held); 1 usage, gate error, or a
# session that failed or stopped short; 2 environment (no node, no claude binary, inside an agent
# session); 124 a session timed out (its process group is killed; the run stays at its last state).
# Bash 3.2 compatible (macOS /bin/bash).
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
CODE_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd -P)"
HELPER="${SCRIPT_DIR}/scheduled.mjs"
RUN_SH="${SCRIPT_DIR}/run.sh"
MCP_CONFIG="${CODE_ROOT}/skills/automation-review/scheduled/mcp-none.json"
TIMEOUT_A="${AUTOMATION_REVIEW_SESSION_A_TIMEOUT_S:-5400}"
TIMEOUT_B="${AUTOMATION_REVIEW_SESSION_B_TIMEOUT_S:-7200}"
TIMEOUT_C="${AUTOMATION_REVIEW_SESSION_C_TIMEOUT_S:-1800}"
TIMEOUT_D="${AUTOMATION_REVIEW_SESSION_D_TIMEOUT_S:-3600}"
# The scheduler-run fix chain of one case (the local runs alone are bounded to 50 min by fix/chain.mjs).
TIMEOUT_D_CHAIN="${AUTOMATION_REVIEW_SESSION_D_CHAIN_TIMEOUT_S:-5400}"
# SPEC-actions Q4: at most 3 fixes per fire (schedule due already caps fixReady at handoff.fix.maxPerRun <= 3).
MAX_FIXES=3
KILL_GRACE_S=10
# The session variables of the agent runtimes (lib/run-receipt/session.mjs, plus CLAUDECODE): set means
# this script was started from inside an agent session, which would make the CLI a nested agent.
AGENT_SESSION_VARS="CLAUDECODE CLAUDE_CODE_SESSION_ID CODEX_THREAD_ID CODEX_SESSION_ID GROK_SESSION_ID"
# The one variable --trigger grok-bot accepts: the Grok session the hourly fire runs in (SPEC-scheduler F2).
GROK_TRIGGER_VAR="GROK_SESSION_ID"

usage() {
  printf 'usage: scheduled.sh <profile> [--force] [--trigger grok-bot|terminal] [--test-seams]\n%s\n' "$1" >&2
  exit 1
}

PROFILE="${1:-}"
[ -n "${PROFILE}" ] || usage "a profile is required"
shift
FORCE=""
TRIGGER="terminal"
TEST_SEAMS=0
while [ $# -gt 0 ]; do
  case "$1" in
    --force) FORCE="--force" ;;
    --test-seams) TEST_SEAMS=1 ;;
    --trigger)
      [ $# -ge 2 ] || usage "--trigger needs a value (grok-bot or terminal)"
      case "$2" in grok-bot | terminal) TRIGGER="$2" ;; *) usage "unknown trigger $2 (grok-bot or terminal)" ;; esac
      shift ;;
    *) usage "unknown argument $1" ;;
  esac
  shift
done
case "${PROFILE}" in -* | *[!a-z0-9-]*) usage "not a profile id: ${PROFILE}" ;; esac
# Test seams (AUTOMATION_REVIEW_TEST_*: other profiles, a fake qa-wdio-fix-jobs, a fake metrics run.sh) are honoured only with
# --trigger terminal --test-seams (AUTOMATION_REVIEW_TEST_SEAMS=1); otherwise every one is removed, and a Grok fire
# can never ask for them. No inherited session case reaches anything either.
if [ "${TEST_SEAMS}" = 1 ]; then
  [ "${TRIGGER}" = terminal ] || usage "--test-seams is for --trigger terminal only"
  export AUTOMATION_REVIEW_TEST_SEAMS=1
else
  for name in $(env | sed -n 's/^\(AUTOMATION_REVIEW_TEST_[A-Za-z0-9_]*\)=.*/\1/p'); do unset "${name}"; done
fi
unset AUTOMATION_REVIEW_SESSION_CASE
PROFILES_DIR="${CODE_ROOT}/skills/automation-review/profiles"
[ "${TEST_SEAMS}" = 1 ] && [ -n "${AUTOMATION_REVIEW_TEST_PROFILES_DIR:-}" ] && PROFILES_DIR="${AUTOMATION_REVIEW_TEST_PROFILES_DIR}"
METRICS_SH="${RUN_SH}"
[ "${TEST_SEAMS}" = 1 ] && [ -n "${AUTOMATION_REVIEW_TEST_METRICS_SH:-}" ] && METRICS_SH="${AUTOMATION_REVIEW_TEST_METRICS_SH}"
[ -f "${PROFILES_DIR}/${PROFILE}.json" ] || usage "unknown profile ${PROFILE}"

# shellcheck disable=SC1091
source "${CODE_ROOT}/lib/run-trace/mainRoot.sh"
if ! load_node_runtime; then
  echo "scheduled.sh: node is not available (NODE_DEPENDENCY_MISSING)" >&2
  exit 2
fi
REPO_ROOT="${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "${SCRIPT_DIR}")}"
export QA_SKILLS_MAIN_ROOT="${REPO_ROOT}"
LOG_DIR="${REPO_ROOT}/output/automation-review/logs"
SESSIONS_DIR="${LOG_DIR}/sessions"
LOCK="${LOG_DIR}/scheduled-${PROFILE}.lock"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/areview-scheduled.XXXXXX")"
OWN_LOCK=0
CHILD=""
LOG_FAILED=0
S_OUT=""
STARTED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
cd "${CODE_ROOT}" || exit 2

cleanup() {
  if [ -n "${CHILD}" ]; then kill -TERM -- "-${CHILD}" 2> /dev/null; fi
  if [ "${OWN_LOCK}" = 1 ]; then rm -rf "${LOCK}"; fi
  rm -rf "${TMP}"
}
trap cleanup EXIT
trap 'exit 143' TERM INT HUP

now_iso() { date -u +%Y-%m-%dT%H:%M:%SZ; }

# fields <json file> <dot path>... → the array F (NUL-separated values from scheduled.mjs field)
fields() {
  local file="$1" v
  shift
  F=()
  node "${HELPER}" field "$@" < "${file}" > "${TMP}/fields" || return 1
  while IFS= read -r -d '' v; do F[${#F[@]}]="${v}"; done < "${TMP}/fields"
}

# log_line <scheduled.mjs log args...>: append one validated line; its JSON goes to stdout (out.log).
log_line() {
  if ! node "${HELPER}" log --profile "${PROFILE}" --trigger "${TRIGGER}" "$@" > "${TMP}/log.json"; then LOG_FAILED=1; fi
  cat "${TMP}/log.json"
}

log_skip() { # reason exit-code: the skip line, without exiting
  log_line --session none --started-at "${STARTED}" --ended-at "$(now_iso)" --exit-code "$2" --skip --reason "$1"
  echo "scheduled.sh: ${PROFILE} skipped (${1})"
}

skip() { # reason exit-code
  log_skip "$1" "$2"
  exit "$2"
}

for name in ${AGENT_SESSION_VARS}; do
  if [ "${TRIGGER}" = grok-bot ] && [ "${name}" = "${GROK_TRIGGER_VAR}" ]; then continue; fi
  if [ -n "${!name:-}" ]; then
    echo "scheduled.sh: started from inside an agent session (${name} is set); the scheduler must be the top of the tree (ADR 0054)" >&2
    skip inside-agent-session 2
  fi
done

# No GROK_* variable reaches the claude child (or anything else started from here), so the Claude session
# does not look nested to whatever reads them (run receipts, the CLI's own guard).
for name in $(env | sed -n 's/^\(GROK_[A-Za-z0-9_]*\)=.*/\1/p'); do unset "${name}"; done

# Single flight per profile: mkdir is atomic; the holder's pid decides whether a lock is stale.
take_lock() {
  mkdir -p "${LOG_DIR}"
  if mkdir "${LOCK}" 2> /dev/null; then echo $$ > "${LOCK}/pid"; OWN_LOCK=1; return 0; fi
  local holder
  holder="$(cat "${LOCK}/pid" 2> /dev/null || true)"
  if [ -n "${holder}" ] && kill -0 "${holder}" 2> /dev/null; then return 1; fi
  # No pid yet and young: another launcher is between mkdir and writing its pid.
  if [ -z "${holder}" ] && [ -z "$(find "${LOCK}" -maxdepth 0 -mmin +5 2> /dev/null)" ]; then return 1; fi
  rm -rf "${LOCK}"
  mkdir "${LOCK}" 2> /dev/null || return 1
  echo $$ > "${LOCK}/pid"
  OWN_LOCK=1
}
take_lock || skip lock-held 0

if ! bash "${RUN_SH}" schedule due --profile "${PROFILE}" ${FORCE} > "${TMP}/due.json"; then
  cat "${TMP}/due.json" >&2
  skip gate-error 1
fi
fields "${TMP}/due.json" due reason open.runDir open.runId latest.runId open.phase fileReady.length fileReady.0.runId \
  fixReady.length fixReady.0.caseId fixReady.0.runId fixReady.1.caseId fixReady.1.runId fixReady.2.caseId fixReady.2.runId || skip gate-error 1
DUE="${F[0]}"; REASON="${F[1]}"; OPEN_DIR="${F[2]}"; OPEN_ID="${F[3]}"; BEFORE_ID="${F[4]}"; OPEN_PHASE="${F[5]}"
READY_COUNT="${F[6]:-0}"; READY_RUN="${F[7]}"
FIX_COUNT="${F[8]:-0}"
FIX_CASES=("${F[9]}" "${F[11]}" "${F[13]}"); FIX_RUNS=("${F[10]}" "${F[12]}" "${F[14]}")
case "${READY_COUNT}" in '' | *[!0-9]*) READY_COUNT=0 ;; esac
case "${FIX_COUNT}" in '' | *[!0-9]*) FIX_COUNT=0 ;; esac
[ "${FIX_COUNT}" -gt "${MAX_FIXES}" ] && FIX_COUNT="${MAX_FIXES}"
if [ "${DUE}" != true ]; then
  [ "${READY_COUNT}" -gt 0 ] || [ "${FIX_COUNT}" -gt 0 ] || skip "${REASON}" 0
  log_skip "${REASON}" 0
fi

command -v claude > /dev/null 2>&1 || skip no-binary 2

# run_bounded <limit s> <stdout file> <stderr file> <command...>: runs the command in its own process group, kills the
# group after <limit> seconds (TERM, then KILL after KILL_GRACE_S). Sets B_RC (exit code) and B_TIMED_OUT (0|1).
run_bounded() {
  local limit="$1" out="$2" err="$3" began grace
  shift 3
  B_TIMED_OUT=0
  set -m # the command gets its own process group, so a timeout kills its children too
  "$@" < /dev/null > "${out}" 2> "${err}" &
  CHILD=$!
  set +m
  began=${SECONDS}
  while kill -0 "${CHILD}" 2> /dev/null; do
    if [ $((SECONDS - began)) -ge "${limit}" ]; then
      B_TIMED_OUT=1
      kill -TERM -- "-${CHILD}" 2> /dev/null
      grace=0
      while kill -0 "${CHILD}" 2> /dev/null && [ "${grace}" -lt "${KILL_GRACE_S}" ]; do sleep 1; grace=$((grace + 1)); done
      kill -KILL -- "-${CHILD}" 2> /dev/null
      break
    fi
    sleep 1
  done
  wait "${CHILD}" 2> /dev/null
  B_RC=$?
  CHILD=""
}

# run_session <A|B|C|D> <timeout s> <open run folder|none (A), run folder (B), none (C: its cases come from due.json, as finish-file), caseId (D)> <before run id>
# <open run id> (C: the first ready case's run; D: its case's run, named on the log line). Sets S_RC (exit code, or
# "null" when timed out), S_EXIT ("<n>" or "timeout", for the finish verbs), S_STARTED, S_STATE, S_RUN_ID, S_RUN_DIR and
# S_OUT (the saved session JSON; empty when the helper refused the session).
# A session the helper refuses (e.g. a case no longer ready) is still a logged line (reason session-refused).
run_session() {
  local s="$1" limit="$2" target="$3" before="$4" open="$5" stamp out err model effort prompt count
  local target_args=(--open-run "${target}")
  [ "${s}" = B ] && target_args=(--run-dir "${target}")
  [ "${s}" = C ] && target_args=(--due "${TMP}/due.json")
  [ "${s}" = D ] && target_args=(--case "${target}")
  S_STARTED="$(now_iso)"
  S_OUT=""
  if ! node "${HELPER}" session --profile "${PROFILE}" --session "${s}" ${target_args[@]+"${target_args[@]}"} > "${TMP}/session"; then
    log_line --session "${s}" --started-at "${S_STARTED}" --ended-at "$(now_iso)" --exit-code 1 --reason session-refused ${open:+--open-run-id "${open}"}
    S_RC=1; S_EXIT=1
    return 1
  fi
  local args=() v
  while IFS= read -r -d '' v; do args[${#args[@]}]="${v}"; done < "${TMP}/session"
  model="${args[0]}"; effort="${args[1]}"; prompt="${args[2]}"; count="${args[3]}"
  local allow=("${args[@]:4:${count}}")
  local deny=("${args[@]:$((4 + count))}")
  local deny_args=()
  [ ${#deny[@]} -gt 0 ] && deny_args=(--disallowedTools "${deny[@]}")
  local case_env=()
  [ "${s}" = D ] && case_env=(env "AUTOMATION_REVIEW_SESSION_CASE=${target}")
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  mkdir -p "${SESSIONS_DIR}"
  out="${SESSIONS_DIR}/${PROFILE}-${stamp}-${s}.json"
  err="${SESSIONS_DIR}/${PROFILE}-${stamp}-${s}.err.log"
  (umask 077 && : > "${out}" && : > "${err}")
  S_OUT="${out}"
  run_bounded "${limit}" "${out}" "${err}" ${case_env[@]+"${case_env[@]}"} claude -p "${prompt}" --model "${model}" --effort "${effort}" --permission-mode dontAsk --output-format json \
    --strict-mcp-config --mcp-config "${MCP_CONFIG}" ${deny_args[@]+"${deny_args[@]}"} --allowedTools "${allow[@]}"
  local result=(--exit-code "${B_RC}")
  [ "${B_TIMED_OUT}" = 1 ] && result=(--exit-code null --reason timeout)
  local ids=()
  [ -n "${before}" ] && ids=(--before-run-id "${before}")
  [ -n "${open}" ] && ids=(${ids[@]+"${ids[@]}"} --open-run-id "${open}")
  log_line --session "${s}" --started-at "${S_STARTED}" --ended-at "$(now_iso)" "${result[@]}" ${ids[@]+"${ids[@]}"}
  S_RC="${B_RC}"; S_EXIT="${B_RC}"
  [ "${B_TIMED_OUT}" = 1 ] && S_RC=null && S_EXIT=timeout
  fields "${TMP}/log.json" line.state line.runId runDir || return 1
  S_STATE="${F[0]}"; S_RUN_ID="${F[1]}"; S_RUN_DIR="${F[2]}"
  echo "scheduled.sh: ${PROFILE} session ${s} exit ${S_RC} state ${S_STATE} run ${S_RUN_ID:-none} (output ${out})"
}

# session_exit [expected state]: the exit code after a session (no state to expect for C or D).
session_exit() {
  if [ "${S_RC}" = null ]; then return 124; fi
  if [ "${S_RC}" != 0 ]; then return 1; fi
  if [ -n "${1:-}" ] && [ "${S_STATE}" != "$1" ]; then return 1; fi
  return 0
}

# session_metrics <letter> <run id> [caseId]: the last session's saved JSON (S_OUT) as a reported attempt on the run's
# records (run.sh metrics session). Best effort: always returns 0; a failed call or a metrics warning is one stderr
# line. No call without a run id or with an empty JSON (a session that printed nothing).
session_metrics() {
  local letter="$1" run="$2" kase="${3:-}" warning
  [ -n "${run}" ] && [ -n "${S_OUT}" ] && [ -s "${S_OUT}" ] || return 0
  local case_args=()
  [ -n "${kase}" ] && case_args=(--case "${kase}")
  if ! bash "${METRICS_SH}" metrics session --file "${S_OUT}" --letter "${letter}" --run-id "${run}" ${case_args[@]+"${case_args[@]}"} > "${TMP}/metrics.json" 2> /dev/null; then
    echo "scheduled.sh: ${PROFILE} session ${letter} metrics not recorded (run ${run})" >&2
    return 0
  fi
  warning="$(node "${HELPER}" field warnings.0 < "${TMP}/metrics.json" 2> /dev/null | tr -d '\0')"
  [ -z "${warning}" ] || echo "scheduled.sh: ${PROFILE} session ${letter} ${warning}" >&2
  return 0
}

# helper <verb> <args...>: one scheduler-run verb of scheduled.mjs (its JSON line to stdout); returns its exit code.
helper() { node "${HELPER}" "$@" --profile "${PROFILE}"; }

# first_failure <code...>: the first non-zero code (0 when all are).
first_failure() {
  local c
  for c in "$@"; do [ "${c}" != 0 ] && { echo "${c}"; return; }; done
  echo 0
}

# run_files: session C, then run.sh file for every pre-session fileReady case (finish-file). Sets FILE_CODE.
run_files() {
  local session_code=1 finish_code=0
  FILE_CODE=0
  [ "${READY_COUNT}" -gt 0 ] || return 0
  if run_session C "${TIMEOUT_C}" none "" "${READY_RUN}"; then session_exit; session_code=$?; fi
  session_metrics C "${READY_RUN}"
  helper finish-file --due "${TMP}/due.json" --started-at "${S_STARTED}" --session-exit "${S_EXIT}" || finish_code=1
  FILE_CODE="$(first_failure "${session_code}" "${finish_code}")"
}

# fix_one <i>: prepare-fix, session D, finish-fix (bounded; killed → settle-fix). Echo nothing; sets ONE_CODE.
fix_one() {
  local c="${FIX_CASES[$1]}" run="${FIX_RUNS[$1]}" session_code=1 chain_code=0
  if ! AUTOMATION_REVIEW_SESSION_CASE="${c}" helper prepare-fix --case "${c}"; then
    log_line --session D --started-at "$(now_iso)" --ended-at "$(now_iso)" --exit-code 1 --reason prepare-failed --open-run-id "${run}"
    ONE_CODE=1
    return
  fi
  if run_session D "${TIMEOUT_D}" "${c}" "" "${run}"; then session_exit; session_code=$?; fi
  run_bounded "${TIMEOUT_D_CHAIN}" "${TMP}/chain.out" "${TMP}/chain.err" \
    env "AUTOMATION_REVIEW_SESSION_CASE=${c}" node "${HELPER}" finish-fix --profile "${PROFILE}" --case "${c}" --started-at "${S_STARTED}" --session-exit "${S_EXIT}"
  cat "${TMP}/chain.out"
  if [ "${B_TIMED_OUT}" = 1 ]; then
    AUTOMATION_REVIEW_SESSION_CASE="${c}" helper settle-fix --case "${c}" --started-at "${S_STARTED}" --reason "fix chain timed out" > /dev/null
    chain_code=124
  elif [ "${B_RC}" != 0 ]; then
    chain_code=1
  fi
  session_metrics D "${run}" "${c}"
  ONE_CODE="$(first_failure "${session_code}" "${chain_code}")"
}

# run_fixes: fix_one for each fixReady case (at most MAX_FIXES), one after the other; a failed one does not stop the
# next. Sets FIX_CODE to the first failure (124 timeout, 1 failure), else 0.
run_fixes() {
  local i=0
  FIX_CODE=0
  while [ "${i}" -lt "${FIX_COUNT}" ]; do
    fix_one "${i}"
    [ "${FIX_CODE}" = 0 ] && FIX_CODE="${ONE_CODE}"
    i=$((i + 1))
  done
}

# finish <exit code of the chain so far>: sessions C and D (each with its scheduler-run half), then exit with the
# first failure (the chain's, else C's, else D's; a failed log write is 1).
finish() {
  run_files
  run_fixes
  local code
  code="$(first_failure "$1" "${FILE_CODE}" "${FIX_CODE}")"
  if [ "${code}" = 0 ] && [ "${LOG_FAILED}" = 1 ]; then code=1; fi
  exit "${code}"
}

# Not due (or disabled), but approved tickets or fixes are ready: sessions C / D alone.
[ "${DUE}" = true ] || finish 0

# Session B's hand agents drive the browser with playwright-cli (pilot 2026-11-19: the trigger's PATH
# lacked it and every check came back BLOCKED). Missing → a logged skip before B (exit 2; session C still
# runs); the run stays handed-off and the next trigger retries its hand check (schedule due: hand-pending).
need_browser() {
  command -v playwright-cli > /dev/null 2>&1 && return 0
  log_skip no-playwright-cli 2
  finish 2
}

# A run of this slot that already handed off (an earlier session B failed): only its hand check runs.
if [ "${OPEN_PHASE}" = hand ]; then
  echo "scheduled.sh: ${PROFILE} run ${OPEN_ID} waits for its hand check: session B only"
  need_browser
  run_session B "${TIMEOUT_B}" "${OPEN_DIR}" "${OPEN_ID}" "${OPEN_ID}" || finish 1
  session_metrics B "${S_RUN_ID}"
  session_exit re-rendered
  finish $?
fi

run_session A "${TIMEOUT_A}" "${OPEN_DIR:-none}" "${BEFORE_ID}" "${OPEN_ID}" || finish 1
session_metrics A "${S_RUN_ID}"
session_exit handed-off
CODE=$?
if [ "${CODE}" != 0 ]; then
  echo "scheduled.sh: ${PROFILE} session B skipped (session A left the run at ${S_STATE})"
  finish "${CODE}"
fi

need_browser
run_session B "${TIMEOUT_B}" "${S_RUN_DIR}" "${S_RUN_ID}" "${S_RUN_ID}" || finish 1
session_metrics B "${S_RUN_ID}"
session_exit re-rendered
finish $?
