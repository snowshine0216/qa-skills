#!/usr/bin/env bash
# qa-wdio-fix-jobs stamp.sh appends trace.jsonl step records around each stamped verb
# (SPEC-verify-areview-cost §4.3 capture 1): {"schema_version":1,"kind":"stage","ts":<ISO UTC>,"stage":<verb>,
# "lifecycle":"open"} before, "close" or "fail" (non-zero exit) after. Best effort: the verb's exit code and stdout
# are unchanged, a missing run dir or no node is a silent no-op.
# Usage: bash tests/qa-wdio-fix-jobs-trace.sh
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
RUN_SH="${ROOT}/skills/qa-wdio-fix-jobs/scripts/run.sh"
STAMP_SH="${ROOT}/skills/qa-wdio-fix-jobs/scripts/lib/stamp.sh"
fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }
pass() { printf 'ok - %s\n' "$1"; }

TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"' EXIT
export QA_SKILLS_MAIN_ROOT="${TMP}"
unset CODEX_THREAD_ID CODEX_SESSION_ID CLAUDE_CODE_SESSION_ID
RUN_DIR="${TMP}/run"
mkdir -p "${RUN_DIR}/work"

# stage:lifecycle per line, after checking every line's shape.
stages_of() {
  node -e '
    const lines = require("fs").readFileSync(process.argv[1], "utf8").trim().split("\n").map((l) => JSON.parse(l))
    const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/
    const keys = "schema_version,kind,ts,stage,lifecycle"
    const bad = lines.find((r) => Object.keys(r).join(",") !== keys || r.schema_version !== 1 || r.kind !== "stage" || !iso.test(r.ts))
    if (bad) { console.error(JSON.stringify(bad)); process.exit(1) }
    console.log(lines.map((r) => `${r.stage}:${r.lifecycle}`).join(" "))' "$1"
}

# shellcheck source=/dev/null
source "${STAMP_SH}"

out="$(qa_wdio_fix_stamped "${RUN_DIR}" scan printf 'payload')" || fail "a passing verb must keep exit 0"
[[ "${out}" == "payload" ]] || fail "stdout changed: '${out}'"
[[ "$(stages_of "${RUN_DIR}/trace.jsonl")" == "scan:open scan:close" ]] || fail "passing verb: $(cat "${RUN_DIR}/trace.jsonl")"
pass "a passing verb appends open then close; stdout unchanged"

status=0
qa_wdio_fix_stamped "${RUN_DIR}" publish bash -c 'exit 3' >/dev/null || status=$?
[[ "${status}" == "3" ]] || fail "a failing verb must keep its exit code, got ${status}"
[[ "$(stages_of "${RUN_DIR}/trace.jsonl")" == "scan:open scan:close publish:open publish:fail" ]] || fail "failing verb: $(cat "${RUN_DIR}/trace.jsonl")"
pass "a failing verb appends open then fail and keeps its exit code"

out="$(qa_wdio_fix_stamped "${TMP}/missing" scan printf 'payload')" || fail "missing run dir must keep exit 0"
[[ "${out}" == "payload" && ! -e "${TMP}/missing" ]] || fail "missing run dir must be a no-op"
out="$(qa_wdio_fix_stamped "" scan printf 'payload')" || fail "empty run dir must keep exit 0"
[[ "${out}" == "payload" ]] || fail "empty run dir changed stdout"
pass "a missing or empty run dir is a no-op"

before="$(cat "${RUN_DIR}/trace.jsonl")"
out="$(PATH=/nonexistent /bin/bash -c 'source "$1"; qa_wdio_fix_trace "$2" scan open; echo "rc=$?"' _ "${STAMP_SH}" "${RUN_DIR}")"
[[ "${out}" == "rc=0" && "$(cat "${RUN_DIR}/trace.jsonl")" == "${before}" ]] || fail "trace without node: got '${out}'"
pass "trace without node is a silent no-op"

# Through run.sh: pr-body against an empty run dir refuses with exit 3 and one JSON line.
rm -f "${RUN_DIR}/trace.jsonl"
status=0
out="$(bash "${RUN_SH}" pr-body --run-dir "${RUN_DIR}" --job J --build 1 --scan "${TMP}/scan.json" 2>/dev/null)" || status=$?
[[ "${status}" == "3" && "${out}" == '{"'* && "$(wc -l <<<"${out}" | tr -d ' ')" == "1" ]] || fail "pr-body: exit ${status}, stdout '${out}'"
[[ "$(stages_of "${RUN_DIR}/trace.jsonl")" == "pr-body:open pr-body:fail" ]] || fail "pr-body trace: $(cat "${RUN_DIR}/trace.jsonl")"
pass "run.sh pr-body traces open/fail next to its stamp"

# scan takes an optional --run-dir for its stamp and trace only: the scan itself runs (a missing worktree is
# its own refusal, exit 3 with one JSON line), not a usage error.
rm -f "${RUN_DIR}/trace.jsonl"
status=0
out="$(bash "${RUN_SH}" scan --worktree "${TMP}/no-worktree" --base main --run-dir "${RUN_DIR}" 2>/dev/null)" || status=$?
[[ "${status}" == "3" && "${out}" == '{"ok":false,"errors":["worktree not found: '* ]] || fail "scan --run-dir: exit ${status}, stdout '${out}'"
[[ "$(stages_of "${RUN_DIR}/trace.jsonl")" == "scan:open scan:fail" ]] || fail "scan --run-dir trace: $(cat "${RUN_DIR}/trace.jsonl")"
status=0
bash "${RUN_SH}" scan --worktree "${TMP}/no-worktree" --base main >/dev/null 2>&1 || status=$?
[[ "${status}" == "3" ]] || fail "scan without --run-dir must keep working, got exit ${status}"
pass "run.sh scan accepts --run-dir for its stamp and trace; callers without it keep working"

# A direct worktree verb without a resolvable case still opens and fails its trace step (the verb itself refuses).
rm -f "${RUN_DIR}/trace.jsonl"
bash "${RUN_SH}" worktree --run-dir "${RUN_DIR}" >/dev/null 2>&1 || true
[[ "$(stages_of "${RUN_DIR}/trace.jsonl")" == "worktree:open worktree:fail" ]] || fail "worktree is not stamped: $(cat "${RUN_DIR}/trace.jsonl" 2>/dev/null)"
pass "run.sh worktree is stamped"

# Run-dir resolution: --run-dir / --plan win without calling node; --case without a run resolves to nothing.
[[ "$(qa_wdio_fix_run_dir --run-dir /a --mode approved-draft --case x:y)" == "/a" ]] || fail "--run-dir must win over --case"
[[ -z "$(qa_wdio_fix_run_dir --mode approved-draft --case 'afternoon:2026-11-19:nope:TC1')" ]] || fail "an unresolvable case must be empty"
[[ -z "$(PATH=/nonexistent /bin/bash -c 'source "$1"; qa_wdio_fix_run_dir --mode approved-draft --case a:b' _ "${STAMP_SH}")" ]] \
  || fail "no node must resolve to nothing"
pass "run-dir resolution keeps --run-dir/--plan precedence and never guesses"
echo "PASS: qa-wdio-fix-jobs trace"
