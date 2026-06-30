#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_SH="${ROOT}/skills/qa-browser-test/scripts/run.sh"
fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }

# 1. --repro-report with no key errors out non-zero
if bash "${RUN_SH}" --repro-report >/dev/null 2>&1; then
  fail "--repro-report with no ISSUE_KEY should exit non-zero"
fi

# 2. --repro-report against a missing run dir errors out non-zero
if bash "${RUN_SH}" --repro-report NOPE-9999 >/dev/null 2>&1; then
  fail "--repro-report against a missing run should exit non-zero"
fi

# 3. usage() documents the flag
bash "${RUN_SH}" --help 2>&1 | grep -q -- '--repro-report' || fail "usage missing --repro-report"

# 4. Stage 8.6 is wired between final_report and suggestion_generation
grep -q 'run_stage repro_report' "${RUN_SH}" || fail "run_stage repro_report not wired"
awk '/run_stage final_report/{fr=NR} /run_stage repro_report/{rr=NR} /run_stage suggestion_generation/{sg=NR} END{ if(!(fr<rr && rr<sg)) exit 1 }' "${RUN_SH}" \
  || fail "repro_report must sit between final_report and suggestion_generation"

# 5. --repro-report backfill block must NOT use command substitution (F1 fix)
# Extract lines between the --repro-report guard and its closing fi, then
# check that none of them wrap node in $(...).
awk '/--repro-report/{found=1} found && /^fi$/{found=0} found' "${RUN_SH}" \
  | grep -q 'out=$(node' && fail "--repro-report block must not wrap node in command substitution" || true

# 6. --repro-report backfill block must export RUN_ID before node call (P2 fix)
awk '/--repro-report/{found=1} found && /^fi$/{found=0} found' "${RUN_SH}" \
  | grep -q 'export RUN_ID=' || fail "--repro-report block must export RUN_ID before node call"

printf 'PASS: qa_browser_repro_report\n'
