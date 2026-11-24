#!/usr/bin/env bash
# tests/qa_test_plan_run_feature.sh — tests for skills/qa-test-plan/references/models/run-feature.sh
# Run: bash tests/qa_test_plan_run_feature.sh            (stubbed statechart, no TLC)
#      RUN_TLC=1 bash tests/qa_test_plan_run_feature.sh  (also checks B3 on the real statechart/TLC)
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="$ROOT/skills/qa-test-plan/references/models/run-feature.sh"
B3="$ROOT/docs/plans/2026-11-24-formal-coverage-base-model/b3-bcin-152"

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# A stub statechart that records its arguments instead of running TLC.
STUB="$TMP/statechart-stub"
printf '#!/usr/bin/env bash\nprintf "%%s\\n" "$@" > "%s/stub-args"\n' "$TMP" > "$STUB"
chmod +x "$STUB"

echo ""
echo "1. No arguments: usage, exit 2"
OUT=$(bash "$SCRIPT" 2>&1); RC=$?
[ "$RC" = 2 ] && ok "exit 2" || nok "exit 2 (got $RC)"
echo "$OUT" | grep -q "Usage" && ok "prints usage" || nok "prints usage"

echo ""
echo "2. A missing input file: exit 2, names it"
OUT=$(bash "$SCRIPT" "$TMP/Nope.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$TMP/out2" 2>&1); RC=$?
[ "$RC" = 2 ] && ok "exit 2" || nok "exit 2 (got $RC)"
echo "$OUT" | grep -q "Nope.tla" && ok "names the missing file" || nok "names the missing file"
[ ! -e "$TMP/out2" ] && ok "creates no output folder" || nok "creates no output folder"

echo ""
echo "3. An existing output folder: exit 2, untouched"
mkdir -p "$TMP/out3" && touch "$TMP/out3/keep"
OUT=$(bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$TMP/out3" 2>&1); RC=$?
[ "$RC" = 2 ] && ok "exit 2" || nok "exit 2 (got $RC)"
[ -e "$TMP/out3/keep" ] && [ ! -e "$TMP/out3/src" ] && ok "folder untouched" || nok "folder untouched"

echo ""
echo "4. Stubbed statechart: copies base and feature into out/src and runs on the copies"
STATECHART="$STUB" bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$TMP/out4" >/dev/null 2>&1; RC=$?
[ "$RC" = 0 ] && ok "exit 0" || nok "exit 0 (got $RC)"
for f in ReportWorkingInstance.tla view.ts DerivedElementsOnBase.tla DerivedElementsOnBase.cfg view-de.ts; do
  [ -f "$TMP/out4/src/$f" ] && ok "copied $f" || nok "copied $f"
done
ARGS="$(tr '\n' ' ' < "$TMP/stub-args" 2>/dev/null)"
[ "$ARGS" = "$TMP/out4/src/DerivedElementsOnBase.tla --config $TMP/out4/src/DerivedElementsOnBase.cfg --view $TMP/out4/src/view-de.ts --out $TMP/out4/out " ] \
  && ok "statechart gets the copies" || nok "statechart gets the copies (got: $ARGS)"

if [ "${RUN_TLC:-0}" = 1 ]; then
  echo ""
  echo "5. Real statechart: B3 from the new path"
  bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$TMP/out5" >/dev/null 2>&1
  R="$TMP/out5/out/report.md"
  grep -q "REACH_DE_AFTER_EXECUTED_UNSAVED_TEMPLATE breaks" "$R" && ok "B3 escape path reached" || nok "B3 escape path reached"
  grep -q "TypeOK, INV_LIVE, INV_CONSUME, INV_DE_CONSUME, NoDeadlock" "$R" && ok "B3 rules hold" || nok "B3 rules hold"
fi

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
