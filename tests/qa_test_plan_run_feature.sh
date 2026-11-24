#!/usr/bin/env bash
# tests/qa_test_plan_run_feature.sh — tests for skills/qa-test-plan/references/models/run-feature.sh
# Run: bash tests/qa_test_plan_run_feature.sh            (stubbed statechart, no TLC)
#      RUN_TLC=1 bash tests/qa_test_plan_run_feature.sh  (also checks B3 on the real statechart/TLC)
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="$ROOT/skills/qa-test-plan/references/models/run-feature.sh"
BASE="$ROOT/skills/qa-test-plan/references/models/report-editor"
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
echo "1. No arguments or too many: usage, exit 2"
OUT=$(bash "$SCRIPT" a b c d e 2>&1); RC=$?
[ "$RC" = 2 ] && ok "five arguments: exit 2" || nok "five arguments: exit 2 (got $RC)"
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
cmp -s "$TMP/out4/src/ReportWorkingInstance.tla" "$BASE/ReportWorkingInstance.tla" && cmp -s "$TMP/out4/src/view.ts" "$BASE/view.ts" \
  && ok "base copied from report-editor/ (found by EXTENDS)" || nok "base copied from report-editor/ (found by EXTENDS)"
ARGS="$(tr '\n' ' ' < "$TMP/stub-args" 2>/dev/null)"
[ "$ARGS" = "$TMP/out4/src/DerivedElementsOnBase.tla --config $TMP/out4/src/DerivedElementsOnBase.cfg --view $TMP/out4/src/view-de.ts --out $TMP/out4/out " ] \
  && ok "statechart gets the copies" || nok "statechart gets the copies (got: $ARGS)"

echo ""
echo "5. No output folder: the run lands in the main checkout's output/qa-test-plan/models/<spec>/<stamp>"
MAIN="$TMP/main"
ERR=$(QA_SKILLS_MAIN_ROOT="$MAIN" STATECHART="$STUB" bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" 2>&1 >/dev/null); RC=$?
[ "$RC" = 0 ] && ok "exit 0" || nok "exit 0 (got $RC: $ERR)"
RUN="$(ls -d "$MAIN"/output/qa-test-plan/models/DerivedElementsOnBase/*/ 2>/dev/null | head -1)"; RUN="${RUN%/}"
[ -n "$RUN" ] && [ -f "$RUN/src/DerivedElementsOnBase.tla" ] && ok "copies land under the main root" || nok "copies land under the main root"
basename "$RUN" | grep -Eq '^[0-9]{8}T[0-9]{6}Z-DerivedElementsOnBase$' && ok "folder named by UTC stamp and cfg" || nok "folder named by UTC stamp and cfg (got $(basename "$RUN"))"
[ -n "$RUN" ] && echo "$ERR" | grep -qF "$RUN" && ok "names the output folder" || nok "names the output folder (got: $ERR)"
ARGS="$(tr '\n' ' ' < "$TMP/stub-args" 2>/dev/null)"
echo "$ARGS" | grep -qF -- "--out $RUN/out" && ok "statechart writes there" || nok "statechart writes there (got: $ARGS)"

echo ""
echo "6. The base alone: run-feature.sh on the base module itself"
QA_SKILLS_MAIN_ROOT="$MAIN" STATECHART="$STUB" bash "$SCRIPT" "$BASE/ReportWorkingInstance.tla" "$BASE/ReportWorkingInstance.cfg" "$BASE/view.ts" >/dev/null 2>&1; RC=$?
[ "$RC" = 0 ] && ok "exit 0" || nok "exit 0 (got $RC)"
ls -d "$MAIN"/output/qa-test-plan/models/ReportWorkingInstance/*/src/ReportWorkingInstance.cfg >/dev/null 2>&1 \
  && ok "base run under models/ReportWorkingInstance" || nok "base run under models/ReportWorkingInstance"

echo ""
echo "7. Parallel runs of one module with no output folder: each gets its own folder"
MAIN7="$TMP/main7"
for i in 1 2 3; do
  QA_SKILLS_MAIN_ROOT="$MAIN7" STATECHART="$STUB" bash "$SCRIPT" "$BASE/ReportWorkingInstance.tla" "$BASE/ReportWorkingInstance.cfg" "$BASE/view.ts" >/dev/null 2>"$TMP/err7-$i" &
done
wait
N=$(ls -d "$MAIN7"/output/qa-test-plan/models/ReportWorkingInstance/*/src 2>/dev/null | wc -l | tr -d ' ')
[ "$N" = 3 ] && ok "three runs, three folders" || nok "three runs, three folders (got $N: $(cat "$TMP"/err7-*))"

echo ""
echo "8. A module whose EXTENDS names no registered base: exit 2, no output folder"
printf -- '---- MODULE Nope ----\nEXTENDS Naturals, Elsewhere\n====\n' > "$TMP/Nope.tla"
OUT=$(STATECHART="$STUB" bash "$SCRIPT" "$TMP/Nope.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$TMP/out8" 2>&1); RC=$?
[ "$RC" = 2 ] && ok "exit 2" || nok "exit 2 (got $RC: $OUT)"
echo "$OUT" | grep -q "no registered base" && ok "says no registered base" || nok "says no registered base (got: $OUT)"
[ ! -e "$TMP/out8" ] && ok "creates no output folder" || nok "creates no output folder"

echo ""
echo "9. Resolved through the registry (QA_MODELS_REGISTRY): a candidate base warns on stderr and still runs"
mkdir -p "$TMP/reg/alt"
cp "$BASE/ReportWorkingInstance.tla" "$TMP/reg/alt/"
printf '// alt view\n' > "$TMP/reg/alt/view.ts"
node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));r.surfaces=r.surfaces.map(s=>({...s,dir:"alt",status:"candidate"}));process.stdout.write(JSON.stringify(r))' \
  "$ROOT/skills/qa-test-plan/references/models/registry.json" > "$TMP/reg/registry.json"
ERR=$(QA_MODELS_REGISTRY="$TMP/reg/registry.json" STATECHART="$STUB" bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$TMP/out9" 2>&1 >/dev/null); RC=$?
[ "$RC" = 0 ] && ok "exit 0" || nok "exit 0 (got $RC: $ERR)"
echo "$ERR" | grep -q "candidate" && ok "warns about the candidate base" || nok "warns about the candidate base (got: $ERR)"
[ "$(cat "$TMP/out9/src/view.ts" 2>/dev/null)" = "// alt view" ] && ok "base view taken from the registry entry's dir" || nok "base view taken from the registry entry's dir"

if [ "${RUN_TLC:-0}" = 1 ]; then
  echo ""
  echo "10. Real statechart: B3 and the base alone"
  bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$TMP/out5" >/dev/null 2>&1
  R="$TMP/out5/out/report.md"
  grep -q "REACH_DE_AFTER_EXECUTED_UNSAVED_TEMPLATE breaks" "$R" && ok "B3 escape path reached" || nok "B3 escape path reached"
  grep -q "TypeOK, INV_LIVE, INV_CONSUME, INV_DE_CONSUME, NoDeadlock" "$R" && ok "B3 rules hold" || nok "B3 rules hold"
  (cd "$BASE" && bash ../run-feature.sh ReportWorkingInstance.tla ReportWorkingInstance.cfg view.ts "$TMP/out10") >/dev/null 2>&1
  R="$TMP/out10/out/report.md"
  grep -q "INV_NOLOSS breaks" "$R" && grep -q "TypeOK, INV_LIVE, INV_CONSUME, NoDeadlock" "$R" && ok "base alone from report-editor/" || nok "base alone from report-editor/"
fi

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
