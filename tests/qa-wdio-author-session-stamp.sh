#!/usr/bin/env bash
# qa-wdio-author run.sh writes a best-effort session stamp (stage 2 spec §4.1).
#
# The run dir (output/qa-wdio-author/<KEY>/runs/<run-id>) is minted inside node by
# resolveRunDir, so the stamp is called from the node entry: start once the run dir exists,
# end when the run returns. The cheapest real path is a bare `run.sh <KEY>`: it mints a run
# under the temp main root and halts at inputs with exit 5, with no network.
#
# A broken stamp (an unsafe session id makes the stamp refuse) must leave the exit code and
# stdout unchanged. Usage: bash tests/qa-wdio-author-session-stamp.sh
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
RUN_SH="${ROOT}/skills/qa-wdio-author/scripts/run.sh"
fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }
pass() { printf 'ok - %s\n' "$1"; }

TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"' EXIT
unset CODEX_THREAD_ID CODEX_SESSION_ID QA_WDIO_RUN_DIR

run_skill() { # <main-root> <session-id>; prints "<exit>" then stdout
  local root="$1" session="$2" status=0 out
  out="$(QA_SKILLS_MAIN_ROOT="${root}" CLAUDE_CODE_SESSION_ID="${session}" \
    bash "${RUN_SH}" BCED-5250 2>/dev/null)" || status=$?
  printf '%s\n%s\n' "${status}" "${out}"
}

sole_run_dir() { # <main-root>
  local runs=("$1"/output/qa-wdio-author/BCED-5250/runs/*)
  [[ ${#runs[@]} -eq 1 && -d "${runs[0]}" ]] || fail "expected one run under $1, got ${runs[*]}"
  printf '%s' "${runs[0]}"
}

good="$(run_skill "${TMP}/good" test-session-1)"
[[ "$(head -n1 <<<"${good}")" == "5" ]] || fail "expected halt exit 5, got $(head -n1 <<<"${good}")"
RUN_DIR="$(sole_run_dir "${TMP}/good")"
STAMP="${RUN_DIR}/receipts/session-claude-test-session-1.json"
[[ -f "${STAMP}" ]] || fail "no stamp at ${STAMP}"
node -e '
  const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))
  const ok = s.skill === "qa-wdio-author" && s.runtime === "claude" && s.sessionId === "test-session-1"
    && typeof s.startedAt === "string" && typeof s.endedAt === "string" && s.startedAt <= s.endedAt
  process.exit(ok ? 0 : 1)' "${STAMP}" || fail "stamp lacks skill/session/startedAt/endedAt: $(cat "${STAMP}")"
pass "mint+halt run stamps start and end"

broken="$(run_skill "${TMP}/broken" 'bad/id')"
BROKEN_DIR="$(sole_run_dir "${TMP}/broken")"
[[ ! -e "${BROKEN_DIR}/receipts" ]] || fail "broken stamp wrote a receipt"
[[ "${broken}" == "${good}" ]] || fail "broken stamp changed exit/stdout:
--- broken
${broken}
--- good
${good}"
pass "broken stamp keeps exit 5 and stdout"

QA_SKILLS_MAIN_ROOT="${TMP}/usage" CLAUDE_CODE_SESSION_ID=test-session-1 \
  bash "${RUN_SH}" BCED-5250 --nope >/dev/null 2>&1 && fail "unknown flag should fail"
[[ ! -e "${TMP}/usage/output" ]] || fail "a usage error created output"
pass "usage error does not stamp"
echo "PASS: qa-wdio-author session stamp"
