#!/usr/bin/env bash
# skills/automation-review/scripts/scheduled.sh (T24, ADR 0054): the scheduler's launcher, the only
# place that starts the agent CLI. A FAKE `claude` first on PATH records its argv, cwd and pid and
# simulates outcomes (FAKE_A / FAKE_B = ok | stop | fail | hang); the real CLI is never reached (every
# case runs under `env -i` with a PATH holding the fake, node, /usr/bin and /bin only, and the no-binary
# case first proves that no claude is on its PATH). The launcher runs under /bin/bash (3.2 on macOS).
# Covered: gate skips (not-due, disabled), lock held / stale, no binary → exit 2,
# inside an agent session → exit 2, A ok → B runs, A stop / failure → B skipped, a timeout kills the
# child's process group, log lines written and valid, model / allowedTools / permission mode exact.
# F2 (SPEC-scheduler): --trigger grok-bot accepts GROK_SESSION_ID alone (Claude / Codex variables still refuse),
# the fake claude sees no GROK_* variable, every line carries trigger, not-due fires go to the fire log only.
# F4 (SPEC-actions): session C (file) runs after A and B, or alone on a not-due fire, when schedule due reports
# fileReady (a profile with handoff.jira from AUTOMATION_REVIEW_TEST_PROFILES_DIR, an approved FAIL PRODUCT);
# nothing ready → no C; its timeout is exit 124 like the others.
# F5 (SPEC-actions): session D (one approved script fix per claude -p) runs after A, B and C, once per case of
# schedule due's fixReady (approved SCRIPT cases of the approved-draft profile), at most 3 per fire; none ready →
# no D; a failed D does not stop the next; its timeout is exit 124.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
SCRIPT="${ROOT}/skills/automation-review/scripts/scheduled.sh"
PASS=0
FAIL=0
ok() { printf 'ok   %s\n' "$1"; PASS=$((PASS + 1)); }
nok() { printf 'FAIL %s\n' "$1"; FAIL=$((FAIL + 1)); }
check() { if eval "$2"; then ok "$1"; else nok "$1"; fi; }

NODE_BIN="$(command -v node)"
T="$(mktemp -d)"
T="$(cd "${T}" && pwd -P)"
trap 'rm -rf "${T}"' EXIT
mkdir -p "${T}/fake/bin" "${T}/home"
# node alone (a symlink), not its whole bin directory: an nvm bin can also hold playwright-cli, which would
# leak into the no-playwright-cli case.
mkdir -p "${T}/node/bin"
ln -s "${NODE_BIN}" "${T}/node/bin/node"
SAFE_PATH="${T}/node/bin:/usr/bin:/bin"
FAKE_PATH="${T}/fake/bin:${SAFE_PATH}"

cat > "${T}/fake/bin/claude" <<'FAKE'
#!/bin/bash
# Fake agent CLI for tests/automation_review_scheduled.sh. Never contacts anything.
mkdir -p "${FAKE_DIR}/calls"
n=$(( $(ls "${FAKE_DIR}/calls" | grep -c '\.argv$') + 1 ))
printf '%s\0' "$@" > "${FAKE_DIR}/calls/${n}.argv"
pwd -P > "${FAKE_DIR}/calls/${n}.cwd"
env | grep '^GROK_' > "${FAKE_DIR}/calls/${n}.grok"
case "$2" in *"(session A, the review)"*) s=A ;; *"(session C, the approved tickets)"*) s=C ;; *"(session D, one approved script fix)"*) s=D ;; *) s=B ;; esac
echo "${s}" > "${FAKE_DIR}/calls/${n}.session"
if [ "${s}" = D ]; then
  case "${FAKE_D:-ok}" in
    ok) echo '{"type":"result","result":"SCHEDULED-RESULT: fix=draft-pr"}'; exit 0 ;;
    fail) echo 'fake failure' >&2; exit 3 ;;
    hang) sleep 60 & echo $! > "${FAKE_DIR}/calls/${n}.childpid"; wait; exit 0 ;;
  esac
fi
if [ "${s}" = C ]; then
  case "${FAKE_C:-ok}" in
    ok) echo '{"type":"result","result":"SCHEDULED-RESULT: filed=1 linked=0 failed=0"}'; exit 0 ;;
    fail) echo 'fake failure' >&2; exit 3 ;;
    hang) sleep 60 & echo $! > "${FAKE_DIR}/calls/${n}.childpid"; wait; exit 0 ;;
  esac
fi
if [ "${s}" = A ]; then mode="${FAKE_A:-ok}"; else mode="${FAKE_B:-ok}"; fi
day="$(date -u +%Y-%m-%d)"
now="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
base="${QA_SKILLS_MAIN_ROOT}/output/automation-review/afternoon"
folder="${day}"
# A new run on a day that already has one gets the next folder (as run.sh does); B checks the newest.
if [ "${s}" = A ] && [ -e "${base}/${day}" ]; then folder="${day}-2"; fi
if [ "${s}" = B ]; then folder="$(ls "${base}" | sort | tail -1)"; fi
dir="${base}/${folder}"
write_run() {
  mkdir -p "${dir}"
  printf '{"apiVersion":"automation-review/v1","runId":"afternoon:%s","state":"%s","history":[{"state":"created","at":"%s"},{"state":"%s","at":"%s"}]}\n' \
    "${folder}" "$1" "${now}" "$1" "${now}" > "${dir}/run.json"
}
case "${mode}" in
  ok)
    if [ "${s}" = A ]; then write_run handed-off; else write_run re-rendered; fi
    printf '{"type":"result","subtype":"success","session_id":"fake-%s","result":"SCHEDULED-RESULT"}\n' "${s}"
    exit 0 ;;
  stop) write_run awaiting-judgment; echo '{"type":"result","result":"SCHEDULED-STOP: denied"}'; exit 0 ;;
  fail) echo '{"type":"result","is_error":true}'; echo 'fake failure' >&2; exit 3 ;;
  hang)
    write_run awaiting-judgment
    sleep 60 &
    echo $! > "${FAKE_DIR}/calls/${n}.childpid"
    wait
    exit 0 ;;
esac
FAKE
chmod +x "${T}/fake/bin/claude"
# Session B's hand agents drive the browser with playwright-cli: a fake one sits next to the fake claude, and
# a second fake PATH has claude only (the preflight case).
printf '#!/bin/bash\nexit 0\n' > "${T}/fake/bin/playwright-cli"
chmod +x "${T}/fake/bin/playwright-cli"
mkdir -p "${T}/fake-nopw/bin"
ln -s "${T}/fake/bin/claude" "${T}/fake-nopw/bin/claude"
NOPW_PATH="${T}/fake-nopw/bin:${SAFE_PATH}"

DATA=""
fresh() { # a new data root; every day at 00:00 local is a slot (always open), or the given settings
  DATA="${T}/data-$1"
  rm -rf "${DATA}" "${T}/fake/calls"
  mkdir -p "${DATA}/output/automation-review/registry"
  local enabled="${2:-true}"
  printf '{"profile":"afternoon","enabled":%s,"days":["mon","tue","wed","thu","fri","sat","sun"],"at":"00:00","changedAt":"2026-01-01T00:00:00Z","by":"cli"}\n' \
    "${enabled}" > "${DATA}/output/automation-review/registry/schedule-settings.jsonl"
}

sched() { # sched [VAR=value ...] -- <scheduled.sh args>
  local envs=()
  while [ "$1" != "--" ]; do envs+=("$1"); shift; done
  shift
  env -i HOME="${T}/home" PATH="${FAKE_PATH}" TMPDIR="${T}" QA_SKILLS_MAIN_ROOT="${DATA}" FAKE_DIR="${T}/fake" \
    ${envs[@]+"${envs[@]}"} /bin/bash "${SCRIPT}" "$@" > "${T}/out" 2> "${T}/err"
}

calls() { ls "${T}/fake/calls" 2>/dev/null | grep -c '\.argv$' | tr -d ' '; }
log_file() { echo "${DATA}/output/automation-review/registry/schedule-log.jsonl"; }
fires_file() { echo "${DATA}/output/automation-review/logs/sessions/afternoon-fires.jsonl"; }
fires_count() { [ -f "$(fires_file)" ] && grep -c . "$(fires_file)" | tr -d ' ' || echo 0; }
log_count() { [ -f "$(log_file)" ] && grep -c . "$(log_file)" | tr -d ' ' || echo 0; }
log_field() { # line number, dot path
  sed -n "$1p" "$(log_file)" | "${NODE_BIN}" "${ROOT}/skills/automation-review/scripts/scheduled.mjs" field "$2" | tr -d '\0'
}
logs_valid() {
  "${NODE_BIN}" --input-type=module -e "
    import { readFileSync } from 'node:fs'
    import { validateScheduleLine } from '${ROOT}/lib/qa-review/scheduleLog.mjs'
    const lines = readFileSync(process.argv[1], 'utf8').split('\n').filter(Boolean)
    const bad = lines.map((l) => validateScheduleLine(JSON.parse(l))).filter((r) => !r.ok)
    process.exit(lines.length > 0 && bad.length === 0 ? 0 : 1)
  " "$(log_file)"
}
argv_of() { tr '\0' '\n' < "${T}/fake/calls/$1.argv"; }
plant_rendered_now() {
  local day now dir
  day="$(date -u +%Y-%m-%d)"; now="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  dir="${DATA}/output/automation-review/afternoon/${day}"
  mkdir -p "${dir}"
  printf '{"apiVersion":"automation-review/v1","runId":"afternoon:%s","state":"%s","history":[{"state":"created","at":"%s"},{"state":"rendered","at":"%s"},{"state":"%s","at":"%s"}]}\n' \
    "${day}" "${1:-re-rendered}" "${now}" "${now}" "${1:-re-rendered}" "${now}" > "${dir}/run.json"
}

echo "1. usage: no profile / an unknown profile is exit 1, nothing logged, the fake never called"
fresh usage
sched --; rc=$?
check "no profile → exit 1" "[ ${rc} -eq 1 ]"
sched -- nope; rc=$?
check "unknown profile → exit 1" "[ ${rc} -eq 1 ]"
check "no log line, no call" "[ $(log_count) -eq 0 ] && [ $(calls) -eq 0 ]"

echo "2. gate: not-due (rendered after the slot) is a quiet skip (fire log only, F2); disabled is logged once per slot; exit 0"
fresh notdue
plant_rendered_now
sched -- afternoon; rc=$?
check "not-due → exit 0" "[ ${rc} -eq 0 ]"
check "no schedule-log line for a not-due fire" "[ $(log_count) -eq 0 ]"
check "one fire-log line under logs/sessions: session null, run null, reason not-due, trigger terminal" "[ $(fires_count) -eq 1 ] && grep -q '\"reason\":\"not-due\"' \"$(fires_file)\" && grep -q '\"session\":null' \"$(fires_file)\" && grep -q '\"trigger\":\"terminal\"' \"$(fires_file)\""
check "the fake was not called" "[ $(calls) -eq 0 ]"
fresh disabled false
sched -- afternoon; rc=$?
check "disabled → exit 0, reason disabled, no call" "[ ${rc} -eq 0 ] && [ \"$(log_field 1 reason)\" = disabled ] && [ $(calls) -eq 0 ] && logs_valid"
sched -- afternoon; rc=$?
check "disabled again on the same slot → exit 0, still one schedule-log line, the second fire in the fire log" "[ ${rc} -eq 0 ] && [ $(log_count) -eq 1 ] && [ $(fires_count) -eq 1 ]"

echo "3. lock: held by a live process → skipped lock-held, exit 0; a stale lock is taken over"
fresh lock
LOCK="${DATA}/output/automation-review/logs/scheduled-afternoon.lock"
mkdir -p "${LOCK}"
sleep 30 & HOLDER=$!
echo "${HOLDER}" > "${LOCK}/pid"
sched -- afternoon; rc=$?
check "held → exit 0, reason lock-held, no call" "[ ${rc} -eq 0 ] && [ \"$(log_field 1 reason)\" = lock-held ] && [ $(calls) -eq 0 ]"
check "the held lock is left in place" "[ -f \"${LOCK}/pid\" ] && [ \"\$(cat \"${LOCK}/pid\")\" = ${HOLDER} ]"
kill "${HOLDER}" 2>/dev/null; wait "${HOLDER}" 2>/dev/null
sched -- afternoon; rc=$?
check "stale (dead pid) → taken over, the chain runs (2 calls), exit 0" "[ ${rc} -eq 0 ] && [ $(calls) -eq 2 ]"
check "the lock is released afterwards" "[ ! -e \"${LOCK}\" ]"

echo "4. no binary: exit 2, logged no-binary, never a fallback"
fresh nobin
if env -i PATH="${SAFE_PATH}" /bin/bash -c 'command -v claude' > /dev/null 2>&1; then
  nok "precondition: a claude binary is on ${SAFE_PATH}; refusing to run the no-binary case"
else
  env -i HOME="${T}/home" PATH="${SAFE_PATH}" TMPDIR="${T}" QA_SKILLS_MAIN_ROOT="${DATA}" /bin/bash "${SCRIPT}" afternoon > "${T}/out" 2> "${T}/err"; rc=$?
  check "exit 2" "[ ${rc} -eq 2 ]"
  check "one skip line, reason no-binary" "[ $(log_count) -eq 1 ] && [ \"$(log_field 1 reason)\" = no-binary ] && logs_valid"
fi

echo "5. inside an agent session (CLAUDECODE set): refused, exit 2, logged, no call"
fresh nested
sched CLAUDECODE=1 -- afternoon; rc=$?
check "exit 2, reason inside-agent-session, no call" "[ ${rc} -eq 2 ] && [ \"$(log_field 1 reason)\" = inside-agent-session ] && [ $(calls) -eq 0 ]"

echo "6. A ok → B runs: exact flags, cwd = the checkout, two valid log lines, exit 0"
fresh chain
sched -- afternoon; rc=$?
check "exit 0" "[ ${rc} -eq 0 ]"
check "two calls: A then B" "[ $(calls) -eq 2 ] && [ \"\$(cat \"${T}/fake/calls/1.session\")\" = A ] && [ \"\$(cat \"${T}/fake/calls/2.session\")\" = B ]"
argv_of 1 > "${T}/a.txt"
argv_of 2 > "${T}/b.txt"
check "A: -p <prompt> first" "[ \"\$(sed -n 1p \"${T}/a.txt\")\" = -p ] && grep -q 'session A, the review' \"${T}/a.txt\""
check "A: --model claude-opus-5-5 (the profile pin)" "grep -A1 -x -- '--model' \"${T}/a.txt\" | tail -1 | grep -qx claude-opus-5-5"
check "A: --permission-mode dontAsk" "grep -A1 -x -- '--permission-mode' \"${T}/a.txt\" | tail -1 | grep -qx dontAsk"
check "A: --output-format json" "grep -A1 -x -- '--output-format' \"${T}/a.txt\" | tail -1 | grep -qx json"
check "A: --strict-mcp-config --mcp-config <empty config>" "grep -qx -- '--strict-mcp-config' \"${T}/a.txt\" && grep -A1 -x -- '--mcp-config' \"${T}/a.txt\" | tail -1 | grep -q 'skills/automation-review/scheduled/mcp-none.json'"
check "A: no --no-session-persistence (the scorecard reads the transcript)" "! grep -qx -- '--no-session-persistence' \"${T}/a.txt\""
check "A: --allowedTools last, exactly the review rules with the data root" "sed -n '/^--allowedTools\$/,\$p' \"${T}/a.txt\" | tail -n +2 > \"${T}/a-tools.txt\" && [ \$(wc -l < \"${T}/a-tools.txt\") -eq 7 ] && grep -qx 'Read' \"${T}/a-tools.txt\" && grep -qx 'Agent(automation-review-judge)' \"${T}/a-tools.txt\" && grep -qxF 'Edit(/${DATA}/output/automation-review/afternoon/*/judgment/**)' \"${T}/a-tools.txt\" && grep -qxF 'Bash(bash skills/automation-review/scripts/run.sh run *)' \"${T}/a-tools.txt\""
check "B: the hand prompt naming the run, the hand rules" "grep -q 'session B, the hand check' \"${T}/b.txt\" && grep -qF \"run.sh hand --run ${DATA}/output/automation-review/afternoon/\" \"${T}/b.txt\" && grep -qx 'Agent(automation-review-hand)' \"${T}/b.txt\" && grep -qxF 'Bash(playwright-cli *)' \"${T}/b.txt\""
check "both sessions run in the code checkout" "[ \"\$(cat \"${T}/fake/calls/1.cwd\")\" = \"${ROOT}\" ] && [ \"\$(cat \"${T}/fake/calls/2.cwd\")\" = \"${ROOT}\" ]"
check "two log lines: A handed-off exit 0, B re-rendered exit 0, same run" "[ $(log_count) -eq 2 ] && [ \"$(log_field 1 session)\" = A ] && [ \"$(log_field 1 state)\" = handed-off ] && [ \"$(log_field 1 exitCode)\" = 0 ] && [ \"$(log_field 2 session)\" = B ] && [ \"$(log_field 2 state)\" = re-rendered ] && [ \"$(log_field 1 runId)\" = \"$(log_field 2 runId)\" ] && [ -n \"$(log_field 1 runId)\" ]"
check "the lines validate" "logs_valid"
check "each session's JSON output saved under logs/sessions" "ls \"${DATA}/output/automation-review/logs/sessions\" | grep -q 'afternoon-.*-A\.json' && ls \"${DATA}/output/automation-review/logs/sessions\" | grep -q 'afternoon-.*-B\.json' && grep -q fake-A \"${DATA}\"/output/automation-review/logs/sessions/*-A.json"

echo "7. A stops short of handed-off (exit 0) → B skipped, exit 1"
fresh stop
sched FAKE_A=stop -- afternoon; rc=$?
check "exit 1, one call, one line A awaiting-judgment" "[ ${rc} -eq 1 ] && [ $(calls) -eq 1 ] && [ $(log_count) -eq 1 ] && [ \"$(log_field 1 state)\" = awaiting-judgment ]"

echo "8. A fails → B skipped, the run left at its last state, exit 1"
fresh fail
sched FAKE_A=fail -- afternoon; rc=$?
check "exit 1, one call" "[ ${rc} -eq 1 ] && [ $(calls) -eq 1 ]"
check "one line: A, exitCode 3, no run (none was made)" "[ $(log_count) -eq 1 ] && [ \"$(log_field 1 exitCode)\" = 3 ] && [ \"$(log_field 1 reason)\" = no-run ] && logs_valid"

echo "9. timeout: the hung session and its children are killed, logged exitCode null / timeout, exit 124"
fresh hang
start=${SECONDS}
sched FAKE_A=hang AUTOMATION_REVIEW_SESSION_A_TIMEOUT_S=1 -- afternoon; rc=$?
took=$((SECONDS - start))
check "exit 124 within a few seconds (took ${took}s)" "[ ${rc} -eq 124 ] && [ ${took} -lt 15 ]"
child="$(cat "${T}/fake/calls/1.childpid" 2>/dev/null)"
check "the fake's own child is gone too (process group killed)" "[ -n \"${child}\" ] && ! kill -0 \"${child}\" 2>/dev/null"
check "one line: A, exitCode null, reason timeout, run at awaiting-judgment" "[ $(log_count) -eq 1 ] && [ -z \"$(log_field 1 exitCode)\" ] && [ \"$(log_field 1 reason)\" = timeout ] && [ \"$(log_field 1 state)\" = awaiting-judgment ] && logs_valid"
check "B was not started" "[ $(calls) -eq 1 ]"

echo "10. B fails → logged, exit 1; --force runs a not-due slot"
fresh bfail
plant_rendered_now
sched FAKE_B=fail -- afternoon --force; rc=$?
check "forced past not-due: A and B ran on the new run; exit 1 after B failed" "[ ${rc} -eq 1 ] && [ $(calls) -eq 2 ] && [ \"$(log_field 1 runId)\" = \"afternoon:$(date -u +%Y-%m-%d)-2\" ] && [ \"$(log_field 2 session)\" = B ] && [ \"$(log_field 2 exitCode)\" = 3 ] && logs_valid"

echo "11. a run of this slot left at handed-off (B failed earlier): the next trigger runs only B on it (pilot 2026-11-19)"
fresh handpending
plant_rendered_now handed-off
sched -- afternoon; rc=$?
check "exit 0, one call and it is session B" "[ ${rc} -eq 0 ] && [ $(calls) -eq 1 ] && [ \"$(cat "${T}/fake/calls/1.session")\" = B ]"
check "one line: B, on the existing run, re-rendered" "[ $(log_count) -eq 1 ] && [ \"$(log_field 1 session)\" = B ] && [ \"$(log_field 1 runId)\" = \"afternoon:$(date -u +%Y-%m-%d)\" ] && [ \"$(log_field 1 state)\" = re-rendered ] && logs_valid"

echo "12. no playwright-cli on PATH: A runs, B is a logged skip (no-playwright-cli), exit 2; the run stays handed-off (pilot 2026-11-19)"
fresh nopw
sched PATH="${NOPW_PATH}" -- afternoon; rc=$?
check "exit 2, only session A called" "[ ${rc} -eq 2 ] && [ $(calls) -eq 1 ] && [ \"$(cat "${T}/fake/calls/1.session")\" = A ]"
check "two lines: A handed-off, then a skip with reason no-playwright-cli" "[ $(log_count) -eq 2 ] && [ \"$(log_field 1 state)\" = handed-off ] && [ \"$(log_field 2 state)\" = skipped ] && [ \"$(log_field 2 reason)\" = no-playwright-cli ] && logs_valid"

echo "13. --trigger grok-bot (SPEC-scheduler F2): GROK_SESSION_ID alone is allowed; Claude / Codex session variables still refuse"
fresh grokplain
sched GROK_SESSION_ID=g1 -- afternoon; rc=$?
check "without the flag GROK_SESSION_ID still refuses: exit 2, inside-agent-session, no call" "[ ${rc} -eq 2 ] && [ \"$(log_field 1 reason)\" = inside-agent-session ] && [ $(calls) -eq 0 ]"
fresh grokbot
sched GROK_SESSION_ID=g1 GROK_HOME_HINT=x -- afternoon --trigger grok-bot; rc=$?
check "grok-bot with GROK_SESSION_ID: the chain runs, exit 0" "[ ${rc} -eq 0 ] && [ $(calls) -eq 2 ]"
check "the fake claude saw no GROK_* variable (A and B)" "[ -f \"${T}/fake/calls/1.grok\" ] && [ -f \"${T}/fake/calls/2.grok\" ] && [ ! -s \"${T}/fake/calls/1.grok\" ] && [ ! -s \"${T}/fake/calls/2.grok\" ]"
check "both lines carry trigger grok-bot and validate" "[ \"$(log_field 1 trigger)\" = grok-bot ] && [ \"$(log_field 2 trigger)\" = grok-bot ] && logs_valid"
for var in CLAUDECODE CLAUDE_CODE_SESSION_ID CODEX_THREAD_ID CODEX_SESSION_ID; do
  fresh "grok-${var}"
  sched GROK_SESSION_ID=g1 "${var}=1" -- afternoon --trigger grok-bot; rc=$?
  check "grok-bot with ${var} set → exit 2, inside-agent-session, trigger grok-bot, no call" "[ ${rc} -eq 2 ] && [ \"$(log_field 1 reason)\" = inside-agent-session ] && [ \"$(log_field 1 trigger)\" = grok-bot ] && [ $(calls) -eq 0 ]"
done
fresh grokbad
sched -- afternoon --trigger cron; rc=$?
check "an unknown trigger is a usage error (exit 1), nothing logged" "[ ${rc} -eq 1 ] && [ $(log_count) -eq 0 ] && [ $(calls) -eq 0 ]"
sched -- afternoon --trigger; rc=$?
check "--trigger without a value is a usage error (exit 1)" "[ ${rc} -eq 1 ] && [ $(log_count) -eq 0 ]"
fresh chain-trigger
sched -- afternoon; rc=$?
check "a terminal run writes trigger terminal" "[ ${rc} -eq 0 ] && [ \"$(log_field 1 trigger)\" = terminal ] && [ \"$(log_field 2 trigger)\" = terminal ]"

# F4: an approved FAIL PRODUCT in a run 3 days old (profile-zone date) and a profile with handoff.jira.
PROFILES_JIRA="${T}/profiles-jira"
plant_ready() { # plant_ready [approved=true]
  "${NODE_BIN}" --input-type=module -e "
    import { plantFailProduct, profilesWithJira } from '${ROOT}/skills/automation-review/scripts/test/file/readyFixture.mjs'
    import { PROFILES_DIR } from '${ROOT}/skills/automation-review/scripts/lib/runstate/loadProfile.mjs'
    import { renameSync, rmSync } from 'node:fs'
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date(Date.now() - 3 * 86400000))
    plantFailProduct(process.argv[1], { date, approved: process.argv[3] !== 'false' })
    rmSync(process.argv[2], { recursive: true, force: true })
    renameSync(profilesWithJira(process.argv[1], PROFILES_DIR, 'afternoon', { project: 'BCIN', issueType: 'Bug' }), process.argv[2])
    console.log('afternoon:' + date)
  " "${DATA}" "${PROFILES_JIRA}" "${1:-true}"
}
session_of() { cat "${T}/fake/calls/$1.session"; }

echo "14. F4: session C runs after A and B when schedule due reports fileReady; same pinned model, its own tools"
fresh file-chain
READY_RUN="$(plant_ready)"
sched AUTOMATION_REVIEW_TEST_PROFILES_DIR="${PROFILES_JIRA}" -- afternoon; rc=$?
check "exit 0, three calls: A, B, then C" "[ ${rc} -eq 0 ] && [ $(calls) -eq 3 ] && [ \"\$(session_of 1)\" = A ] && [ \"\$(session_of 2)\" = B ] && [ \"\$(session_of 3)\" = C ]"
argv_of 3 > "${T}/c.txt"
check "C: the session C prompt naming the run.sh file command of the ready case" "grep -q 'session C, the approved tickets' \"${T}/c.txt\" && grep -qF 'run.sh file --run ${DATA}/output/automation-review/afternoon/' \"${T}/c.txt\""
check "C: --model claude-opus-5-5, --permission-mode dontAsk" "grep -A1 -x -- '--model' \"${T}/c.txt\" | tail -1 | grep -qx claude-opus-5-5 && grep -A1 -x -- '--permission-mode' \"${T}/c.txt\" | tail -1 | grep -qx dontAsk"
check "C: --allowedTools exactly the file rules" "sed -n '/^--allowedTools\$/,\$p' \"${T}/c.txt\" | tail -n +2 > \"${T}/c-tools.txt\" && [ \$(wc -l < \"${T}/c-tools.txt\") -eq 4 ] && grep -qxF 'Edit(/${DATA}/output/automation-review/afternoon/*/handoff/jira/**)' \"${T}/c-tools.txt\" && grep -qxF 'Bash(bash skills/automation-review/scripts/run.sh file *)' \"${T}/c-tools.txt\""
check "three log lines; the C line names the ready case's run, exit 0, and they validate" "[ $(log_count) -eq 3 ] && [ \"$(log_field 3 session)\" = C ] && [ \"$(log_field 3 runId)\" = \"${READY_RUN}\" ] && [ \"$(log_field 3 exitCode)\" = 0 ] && logs_valid"

echo "15. F4: on a not-due fire with fileReady, session C runs alone"
fresh file-alone
READY_RUN="$(plant_ready)"
plant_rendered_now
sched AUTOMATION_REVIEW_TEST_PROFILES_DIR="${PROFILES_JIRA}" -- afternoon --trigger terminal; rc=$?
check "exit 0, one call and it is session C" "[ ${rc} -eq 0 ] && [ $(calls) -eq 1 ] && [ \"\$(session_of 1)\" = C ]"
check "the not-due fire still goes to the fire log; one schedule-log line, session C" "[ $(fires_count) -eq 1 ] && [ $(log_count) -eq 1 ] && [ \"$(log_field 1 session)\" = C ] && [ \"$(log_field 1 runId)\" = \"${READY_RUN}\" ] && logs_valid"

echo "16. F4: nothing ready (not approved) → no session C; a not-due fire stays a fire-log line only"
fresh file-none
plant_ready false > /dev/null
sched AUTOMATION_REVIEW_TEST_PROFILES_DIR="${PROFILES_JIRA}" -- afternoon; rc=$?
check "due: A and B only (no C)" "[ ${rc} -eq 0 ] && [ $(calls) -eq 2 ] && [ $(log_count) -eq 2 ]"
fresh file-none-notdue
plant_ready false > /dev/null
plant_rendered_now
sched AUTOMATION_REVIEW_TEST_PROFILES_DIR="${PROFILES_JIRA}" -- afternoon; rc=$?
check "not due: no call, no schedule-log line, one fire-log line" "[ ${rc} -eq 0 ] && [ $(calls) -eq 0 ] && [ $(log_count) -eq 0 ] && [ $(fires_count) -eq 1 ]"

echo "17. F4: session C timeout → killed, logged exitCode null / timeout, exit 124"
fresh file-hang
plant_ready > /dev/null
plant_rendered_now
start=${SECONDS}
sched AUTOMATION_REVIEW_TEST_PROFILES_DIR="${PROFILES_JIRA}" FAKE_C=hang AUTOMATION_REVIEW_SESSION_C_TIMEOUT_S=1 -- afternoon; rc=$?
took=$((SECONDS - start))
check "exit 124 within a few seconds (took ${took}s)" "[ ${rc} -eq 124 ] && [ ${took} -lt 15 ]"
child="$(cat "${T}/fake/calls/1.childpid" 2>/dev/null)"
check "the fake's own child is gone too" "[ -n \"${child}\" ] && ! kill -0 \"${child}\" 2>/dev/null"
check "one C line: exitCode null, reason timeout" "[ $(log_count) -eq 1 ] && [ \"$(log_field 1 session)\" = C ] && [ -z \"$(log_field 1 exitCode)\" ] && [ \"$(log_field 1 reason)\" = timeout ] && logs_valid"

echo "18. F4: A fails → B skipped, C still files the approved cases; the exit code keeps A's failure"
fresh file-afail
plant_ready > /dev/null
sched AUTOMATION_REVIEW_TEST_PROFILES_DIR="${PROFILES_JIRA}" FAKE_A=fail -- afternoon; rc=$?
check "exit 1, two calls: A then C" "[ ${rc} -eq 1 ] && [ $(calls) -eq 2 ] && [ \"\$(session_of 1)\" = A ] && [ \"\$(session_of 2)\" = C ]"

# F5: approved SCRIPT cases (fix approvals) in a run 3 days old; the committed afternoon profile is approved-draft.
plant_fixes() { # plant_fixes <count> [approved=true]; prints the caseIds, oldest approval first
  "${NODE_BIN}" --input-type=module -e "
    import { plantFixable } from '${ROOT}/skills/automation-review/scripts/test/fix/readyFixture.mjs'
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date(Date.now() - 3 * 86400000))
    const approved = process.argv[3] !== 'false'
    for (let i = 1; i <= Number(process.argv[2]); i += 1) {
      const approvedAt = approved ? new Date(Date.now() - (10 - i) * 3600000).toISOString().replace(/\\.\\d{3}Z\$/, 'Z') : null
      console.log(plantFixable(process.argv[1], { date, tc: 'TC7000' + i, approvedAt }))
    }
  " "${DATA}" "$1" "${2:-true}"
}
d_calls() { local n=0 i; for i in $(seq 1 "$(calls)"); do [ "$(session_of "${i}")" = D ] && n=$((n + 1)); done; echo "${n}"; }

echo "19. F5: sessions A → B → C → D on one fire when tickets and fixes are ready; D has its own prompt and tools, same model"
fresh fix-chain
plant_ready > /dev/null
FIX_CASE="$(plant_fixes 1)"
sched AUTOMATION_REVIEW_TEST_PROFILES_DIR="${PROFILES_JIRA}" -- afternoon; rc=$?
check "exit 0, four calls: A, B, C, D" "[ ${rc} -eq 0 ] && [ $(calls) -eq 4 ] && [ \"\$(session_of 1)\" = A ] && [ \"\$(session_of 2)\" = B ] && [ \"\$(session_of 3)\" = C ] && [ \"\$(session_of 4)\" = D ]"
argv_of 4 > "${T}/d.txt"
check "D: the session D prompt naming the case and its exact publish command" "grep -q 'session D, one approved script fix' \"${T}/d.txt\" && grep -qF \"case \\\`${FIX_CASE}\\\`\" \"${T}/d.txt\" && grep -qF 'run.sh publish --mode approved-draft' \"${T}/d.txt\""
check "D: --model claude-opus-5-5, --permission-mode dontAsk" "grep -A1 -x -- '--model' \"${T}/d.txt\" | tail -1 | grep -qx claude-opus-5-5 && grep -A1 -x -- '--permission-mode' \"${T}/d.txt\" | tail -1 | grep -qx dontAsk"
check "D: --allowedTools exactly the fix rules (20), no git / gh" "sed -n '/^--allowedTools\$/,\$p' \"${T}/d.txt\" | tail -n +2 > \"${T}/d-tools.txt\" && [ \$(wc -l < \"${T}/d-tools.txt\") -eq 20 ] && grep -qxF 'Edit(/${DATA}/output/automation-review/fix-worktrees/afternoon/**)' \"${T}/d-tools.txt\" && ! grep -qE '^Bash\\((git|gh) ' \"${T}/d-tools.txt\""
check "four log lines; the D line names its case's run, exit 0, and they validate" "[ $(log_count) -eq 4 ] && [ \"$(log_field 4 session)\" = D ] && [ \"$(log_field 4 runId)\" = \"\${FIX_CASE%%:wdio-jenkins:*}\" ] && [ \"$(log_field 4 exitCode)\" = 0 ] && logs_valid"

echo "20. F5: at most 3 fixes per fire, oldest approval first; a not-due fire runs D alone"
fresh fix-cap
FIRST="$(plant_fixes 4 | head -1)"
plant_rendered_now
sched -- afternoon; rc=$?
check "exit 0, three calls, all session D" "[ ${rc} -eq 0 ] && [ $(calls) -eq 3 ] && [ \"\$(d_calls)\" = 3 ]"
check "the first D is the oldest approval" "argv_of 1 | grep -qF \"case \\\`${FIRST}\\\`\""
check "three D lines in schedule-log, the not-due fire in the fire log" "[ $(log_count) -eq 3 ] && [ $(fires_count) -eq 1 ] && logs_valid"

echo "21. F5: nothing approved → no session D; a not-due fire stays a fire-log line only"
fresh fix-none
plant_fixes 2 false > /dev/null
plant_rendered_now
sched -- afternoon; rc=$?
check "no call, no schedule-log line, one fire-log line" "[ ${rc} -eq 0 ] && [ $(calls) -eq 0 ] && [ $(log_count) -eq 0 ] && [ $(fires_count) -eq 1 ]"

echo "22. F5: a failed D does not stop the next; the fire exits 1"
fresh fix-fail
plant_fixes 2 > /dev/null
plant_rendered_now
sched FAKE_D=fail -- afternoon; rc=$?
check "exit 1, two D calls, two D lines with exit code 3" "[ ${rc} -eq 1 ] && [ \"\$(d_calls)\" = 2 ] && [ \"$(log_field 1 exitCode)\" = 3 ] && [ \"$(log_field 2 exitCode)\" = 3 ] && logs_valid"

echo "23. F5: session D timeout → killed, logged exitCode null / timeout, exit 124"
fresh fix-hang
plant_fixes 1 > /dev/null
plant_rendered_now
start=${SECONDS}
sched FAKE_D=hang AUTOMATION_REVIEW_SESSION_D_TIMEOUT_S=1 -- afternoon; rc=$?
took=$((SECONDS - start))
check "exit 124 within a few seconds (took ${took}s)" "[ ${rc} -eq 124 ] && [ ${took} -lt 15 ]"
child="$(cat "${T}/fake/calls/1.childpid" 2>/dev/null)"
check "the fake's own child is gone too" "[ -n \"${child}\" ] && ! kill -0 \"${child}\" 2>/dev/null"
check "one D line: exitCode null, reason timeout" "[ $(log_count) -eq 1 ] && [ \"$(log_field 1 session)\" = D ] && [ -z \"$(log_field 1 exitCode)\" ] && [ \"$(log_field 1 reason)\" = timeout ] && logs_valid"

printf '\n%d passed, %d failed\n' "${PASS}" "${FAIL}"
[ "${FAIL}" -eq 0 ]
