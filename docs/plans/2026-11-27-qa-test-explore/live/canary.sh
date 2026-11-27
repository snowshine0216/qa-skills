#!/usr/bin/env bash
# X9 operator script: the grid able-to-fail canary on the formal lane (QA_FORMAL_BACKTEST, fixture F4, 90 s), then
# canary-check and the lane safety checks (sessions closed, no Chrome on the profile root, port free, lane inventory
# identical, F4 unchanged, password scan). Writes <main>/output/qa-test-explore/X9/canary-grid-F4-<UTC>/.
# Lessons of attempt 1: the profile root must exist before run.sh (else Chrome is orphaned on port 9343), and the
# Chrome pattern is passed as one argument. Exit 0 only when canary-check passes and every safety check is clean.
# Usage: bash docs/plans/2026-11-27-qa-test-explore/live/canary.sh   (DRY_RUN=1: run.sh's dry run, no login, no checks)
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../../../.." && pwd)"
# shellcheck disable=SC1091
source "$REPO/lib/run-trace/mainRoot.sh"
MAIN="${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "$REPO")}"
export ENV_FILE="${ENV_FILE:-$MAIN/.env}"
F4=2077EB09EB4C62C849138E958B2DCC89
PORT=9343
OUT="$MAIN/output/qa-test-explore/X9/canary-grid-F4-$(date -u +%Y%m%dT%H%M%SZ)"
PROF="$OUT/profiles"
NODE=(node --use-system-ca --no-warnings)
cd "$REPO" || exit 2
if (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then echo "port $PORT in use: lsof -nP -iTCP:$PORT -sTCP:LISTEN" >&2; exit 2; fi
mkdir -p "$PROF"
run() { USER_VAR=QA_FORMAL_BACKTEST_USER PASS_VAR=QA_FORMAL_BACKTEST_PASS MODE=grid bash docs/plans/2026-11-25-formal-integration/pbt/run.sh "$OUT" "$PROF" "$F4" 90s; }
if [ "${DRY_RUN:-0}" = 1 ]; then DRY_RUN=1 run; exit $?; fi
inventory() { "${NODE[@]}" docs/plans/2026-11-25-formal-integration/infra/lane-fixture.mjs inventory; }
inventory > "$OUT/inventory-before.txt" || { echo "inventory read failed" >&2; exit 2; }
run > "$OUT/run.sh.log" 2>&1; echo "run.sh exit $?"; tail -4 "$OUT/run.sh.log"
canary=1
if bombadil trace --json "$OUT/run.bin" > "$OUT/trace.json" 2> "$OUT/trace.err"; then
  node skills/qa-test-explore/scripts/explore.mjs canary-check "$OUT/trace.json" && canary=0
  jq -c '.metadata.snapshots[]? | select(.name=="tracker") | .value.stats' "$OUT/trace.json" | tail -1
else echo "bombadil trace failed (see $OUT/trace.err)"; fi
safe=0
"${NODE[@]}" docs/plans/2026-11-25-formal-integration/infra/close-lane-sessions.mjs | tee "$OUT/close-sessions.json"
grep -q '"after":0' "$OUT/close-sessions.json" || { echo "UNSAFE: lane sessions left"; safe=1; }
pkill -f -- "--user-data-dir=$PROF"; sleep 2
if pgrep -f -- "--user-data-dir=$PROF" >/dev/null; then echo "UNSAFE: Chrome left on $PROF"; safe=1; else echo "no Chrome on the profile root"; fi
if (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then echo "UNSAFE: port $PORT still in use"; safe=1; fi
inventory > "$OUT/inventory-after.txt"
if diff -q "$OUT/inventory-before.txt" "$OUT/inventory-after.txt" >/dev/null; then echo "lane inventory identical"; else echo "UNSAFE: lane inventory changed"; safe=1; fi
"${NODE[@]}" "$HERE/baseline.mjs" "$F4" > "$OUT/f4-after.json" && jq -c '.originals' "$OUT/f4-after.json"
node "$HERE/scan.mjs" "$OUT" QA_FORMAL_BACKTEST_PASS QA_LIBRARY_ADMINISTRATOR_PASS | tee "$OUT/scan.json"
grep -q '"hits":0' "$OUT/scan.json" || { echo "UNSAFE: password hits"; safe=1; }
echo "out: $OUT  canary: $([ $canary = 0 ] && echo PASS || echo FAIL)  safety: $([ $safe = 0 ] && echo clean || echo UNSAFE)"
[ $canary = 0 ] && [ $safe = 0 ]
