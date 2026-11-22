#!/usr/bin/env bash
# qa-wdio-fix-jobs run.sh writes a best-effort session stamp (stage 2 spec §4.1).
#
# `validate` and `pr-body` are the subcommands that work on a run dir: pr-body names it with
# --run-dir, and validate derives it from --plan <run-dir>/work/fix_plan.json exactly as
# planAuthorization.mjs does. Both are run against an empty run dir, so each refuses with exit 3
# and one JSON line on stdout; that is the cheapest real path and needs no network.
#
# A broken stamp (an unsafe session id makes stamp.mjs exit 2, or no node on PATH) must leave the
# exit code and stdout unchanged. Usage: bash tests/qa-wdio-fix-jobs-session-stamp.sh
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
RUN_SH="${ROOT}/skills/qa-wdio-fix-jobs/scripts/run.sh"
STAMP_SH="${ROOT}/skills/qa-wdio-fix-jobs/scripts/lib/stamp.sh"
fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }
pass() { printf 'ok - %s\n' "$1"; }

TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"' EXIT
export QA_SKILLS_MAIN_ROOT="${TMP}"
unset CODEX_THREAD_ID CODEX_SESSION_ID
RUN_DIR="${TMP}/output/qa-wdio-fix-jobs/LibraryHomePage_WDIO"
mkdir -p "${RUN_DIR}/work" "${RUN_DIR}/context"
STAMP="${RUN_DIR}/receipts/session-claude-test-session-1.json"

run_skill() { # <session-id> <subcommand>; prints "<exit>" then stdout lines
  local session="$1" sub="$2" status=0 out
  case "${sub}" in
    pr-body) out="$(CLAUDE_CODE_SESSION_ID="${session}" bash "${RUN_SH}" pr-body --run-dir "${RUN_DIR}" \
      --job LibraryHomePage_WDIO --build 1 --scan "${TMP}/scan.json" 2>/dev/null)" || status=$? ;;
    validate) out="$(CLAUDE_CODE_SESSION_ID="${session}" bash "${RUN_SH}" validate --worktree "${TMP}" \
      --spec tests/wdio/specs/a.spec.js --reuse-evidence "${RUN_DIR}/context/page_object_reuse.json" \
      --plan "${RUN_DIR}/work/fix_plan.json" 2>/dev/null)" || status=$? ;;
  esac
  printf '%s\n%s\n' "${status}" "${out}"
}

assert_stamp() { # <label>
  [[ -f "${STAMP}" ]] || fail "$1: no stamp at ${STAMP}"
  node -e '
    const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))
    const ok = s.skill === "qa-wdio-fix-jobs" && s.runtime === "claude" && s.sessionId === "test-session-1"
      && typeof s.startedAt === "string" && typeof s.endedAt === "string"
    process.exit(ok ? 0 : 1)' "${STAMP}" || fail "$1: stamp lacks skill/session/startedAt/endedAt: $(cat "${STAMP}")"
}

for sub in pr-body validate; do
  rm -rf "${RUN_DIR}/receipts"
  broken="$(run_skill 'bad/id' "${sub}")"
  [[ ! -e "${RUN_DIR}/receipts" ]] || fail "${sub}: broken stamp wrote a receipt"
  good="$(run_skill test-session-1 "${sub}")"
  [[ "$(head -n1 <<<"${good}")" == "3" ]] || fail "${sub}: expected exit 3, got $(head -n1 <<<"${good}")"
  [[ "${broken}" == "${good}" ]] || fail "${sub}: broken stamp changed exit/stdout:
--- broken
${broken}
--- good
${good}"
  [[ "$(sed -n 2p <<<"${good}")" == '{"'* ]] || fail "${sub}: stdout is not the command's JSON line"
  [[ "$(wc -l <<<"${good}" | tr -d ' ')" == "2" ]] || fail "${sub}: stamp leaked onto stdout"
  assert_stamp "${sub}"
  pass "${sub} stamps start+end; broken stamp keeps exit 3 and stdout"
done

# help does not stamp; direct scan names no run dir (its JSON goes to stdout), so it stamps nothing.
rm -rf "${RUN_DIR}/receipts"
CLAUDE_CODE_SESSION_ID=test-session-1 bash "${RUN_SH}" --help >/dev/null 2>&1 || true
CLAUDE_CODE_SESSION_ID=test-session-1 bash "${RUN_SH}" scan --worktree "${RUN_DIR}" --base HEAD >/dev/null 2>&1 || true
[[ ! -e "${RUN_DIR}/receipts" ]] || fail "help or a run-dir-less scan stamped"
pass "help, and scan without a run dir, do not stamp"

# The helper with no node on PATH: returns 0 and prints nothing.
out="$(PATH=/nonexistent CLAUDE_CODE_SESSION_ID=test-session-1 /bin/bash -c \
  'source "$1"; qa_wdio_fix_stamp "$2" start; echo "rc=$?"' _ "${STAMP_SH}" "${RUN_DIR}")"
[[ "${out}" == "rc=0" ]] || fail "helper without node: got '${out}'"
[[ ! -e "${RUN_DIR}/receipts" ]] || fail "helper without node wrote a stamp"
pass "helper without node is a silent no-op"

# Run-dir derivation: --run-dir wins; --plan must end in /work/fix_plan.json.
# shellcheck source=/dev/null
source "${STAMP_SH}"
[[ "$(qa_wdio_fix_run_dir --run-dir=/a/b --job x)" == "/a/b" ]] || fail "--run-dir= form"
[[ "$(qa_wdio_fix_run_dir --plan /r/JOB/work/fix_plan.json)" == "/r/JOB" ]] || fail "--plan form"
[[ "$(qa_wdio_fix_run_dir --plan=/r/JOB/work/fix_plan.json)" == "/r/JOB" ]] || fail "--plan= form"
[[ -z "$(qa_wdio_fix_run_dir --plan /r/JOB/plan.json)" ]] || fail "unrecognised --plan must not guess"
[[ -z "$(qa_wdio_fix_run_dir --worktree /w)" ]] || fail "no run dir arg must be empty"
pass "run-dir derivation"
echo "PASS: qa-wdio-fix-jobs session stamp"
