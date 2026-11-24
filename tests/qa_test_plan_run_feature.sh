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

# run.json checks: jget <file> <js expression on r> prints the value as JSON.
jget() { node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.stdout.write(JSON.stringify((0,eval)("(r)=>"+process.argv[2])(r)))' "$1" "$2" 2>/dev/null; }
# A stub statechart that writes the captured B3 outputs into --out and exits 1, as TLC does when a rule breaks.
TLC_FIX="$ROOT/skills/qa-test-plan/scripts/test/formal/fixtures/tlc/b3"
STUB_B3="$TMP/statechart-b3"
cat > "$STUB_B3" <<EOF
#!/usr/bin/env bash
while [ "\$#" -gt 0 ]; do [ "\$1" = --out ] && OUTD="\$2"; shift; done
mkdir -p "\$OUTD" && cp "$TLC_FIX/tlc.out" "$TLC_FIX/report.md" "\$OUTD/"
exit 1
EOF
chmod +x "$STUB_B3"

echo ""
echo "10. A broken rule: statechart exits 1, run-feature still writes run.json and exits 1"
STATECHART="$STUB_B3" bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$TMP/out10" >/dev/null 2>"$TMP/err10"; RC=$?
[ "$RC" = 1 ] && ok "exit 1 propagated" || nok "exit 1 propagated (got $RC: $(cat "$TMP/err10"))"
J="$TMP/out10/run.json"
[ "$(jget "$J" 'r.schema')" = '"formal-tlc-run/v1"' ] && ok "run.json written (formal-tlc-run/v1)" || nok "run.json written (formal-tlc-run/v1)"
[ "$(jget "$J" '[r.statesGenerated,r.distinctStates,r.depth,r.exit]')" = '[37,24,4,1]' ] && ok "counts from tlc.out, exit 1" || nok "counts from tlc.out, exit 1 (got $(jget "$J" '[r.statesGenerated,r.distinctStates,r.depth,r.exit]'))"
[ "$(jget "$J" '[r.surface,r.module,r.cfg,r.purpose,r.featureDir]')" = '["report-editor","DerivedElementsOnBase","DerivedElementsOnBase.cfg","check",null]' ] \
  && ok "surface, module, purpose check, no feature folder" || nok "surface, module, purpose check, no feature folder (got $(jget "$J" '[r.surface,r.module,r.cfg,r.purpose,r.featureDir]'))"
[ "$(jget "$J" 'r.rulesBroken.map(x=>x.name).concat(r.reach.map(x=>x.name))')" = '["INV_NOLOSS","INV_ASK","REACH_DE_AFTER_EXECUTED_UNSAVED_TEMPLATE","REACH_DE_AFTER_EXECUTED_TEMPLATE_EDIT"]' ] \
  && ok "broken rules and reach targets from report.md" || nok "broken rules and reach targets from report.md"
[ "$(jget "$J" 'typeof r.wallMs==="number"&&r.wallMs>=0&&r.startedAt<=r.endedAt')" = true ] && ok "clock recorded" || nok "clock recorded"

echo ""
echo "11. A module in <feature-dir>/model/: featureDir inferred, a pointer appended to <feature-dir>/formal/runs.jsonl"
MAIN11="$TMP/main11"; FD="$MAIN11/output/qa-test-plan/DEMO-1"
mkdir -p "$FD/model" && cp "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$FD/model/"
QA_SKILLS_MAIN_ROOT="$MAIN11" STATECHART="$STUB_B3" bash "$SCRIPT" "$FD/model/DerivedElementsOnBase.tla" "$FD/model/DerivedElementsOnBase.cfg" "$FD/model/view-de.ts" >/dev/null 2>"$TMP/err11"; RC=$?
[ "$RC" = 1 ] && ok "exit 1" || nok "exit 1 (got $RC: $(cat "$TMP/err11"))"
RUN11="$(ls -d "$MAIN11"/output/qa-test-plan/models/DerivedElementsOnBase/*/ 2>/dev/null | head -1)"; RUN11="${RUN11%/}"
[ "$(jget "$RUN11/run.json" 'r.featureDir')" = '"output/qa-test-plan/DEMO-1"' ] && ok "featureDir relative to the main checkout" || nok "featureDir relative to the main checkout (got $(jget "$RUN11/run.json" 'r.featureDir'))"
LINES=$(wc -l < "$FD/formal/runs.jsonl" 2>/dev/null | tr -d ' ')
[ "$LINES" = 1 ] && ok "one runs.jsonl line" || nok "one runs.jsonl line (got $LINES)"
head -1 "$FD/formal/runs.jsonl" > "$TMP/line11.json" 2>/dev/null
[ "$(jget "$TMP/line11.json" '[r.schema,r.purpose,r.run]')" = "[\"formal-tlc-run-pointer/v1\",\"check\",\"output/qa-test-plan/models/DerivedElementsOnBase/$(basename "$RUN11")/run.json\"]" ] \
  && ok "pointer names the run, relative" || nok "pointer names the run, relative (got $(cat "$TMP/line11.json"))"
# B3 breaks only base rules (INVARIANTs of ReportWorkingInstance.cfg): no feature rule, in run.json and the pointer.
[ "$(jget "$RUN11/run.json" 'r.featureRulesBroken')" = '[]' ] && [ "$(jget "$TMP/line11.json" 'r.featureRulesBroken')" = '[]' ] \
  && ok "featureRulesBroken [] in run.json and pointer (only base rules broke)" || nok "featureRulesBroken (got $(jget "$RUN11/run.json" 'r.featureRulesBroken') / $(jget "$TMP/line11.json" 'r.featureRulesBroken'))"

echo ""
echo "12. An able-to-fail copy outside model/: --purpose and --feature-dir, flags before or after the positionals"
mkdir -p "$TMP/scratch12" && cp "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$TMP/scratch12/"
QA_SKILLS_MAIN_ROOT="$MAIN11" STATECHART="$STUB_B3" bash "$SCRIPT" --purpose able-to-fail "$TMP/scratch12/DerivedElementsOnBase.tla" "$TMP/scratch12/DerivedElementsOnBase.cfg" "$TMP/scratch12/view-de.ts" "$TMP/out12" --feature-dir "$FD" >/dev/null 2>"$TMP/err12"; RC=$?
[ "$RC" = 1 ] && ok "exit 1" || nok "exit 1 (got $RC: $(cat "$TMP/err12"))"
[ "$(jget "$TMP/out12/run.json" '[r.purpose,r.featureDir]')" = '["able-to-fail","output/qa-test-plan/DEMO-1"]' ] && ok "purpose and feature folder from the flags" || nok "purpose and feature folder from the flags (got $(jget "$TMP/out12/run.json" '[r.purpose,r.featureDir]'))"
tail -1 "$FD/formal/runs.jsonl" > "$TMP/line12.json" 2>/dev/null
[ "$(jget "$TMP/line12.json" '[r.purpose,r.run]')" = '["able-to-fail",null]' ] && ok "second pointer: able-to-fail, run outside the main checkout is null" || nok "second pointer (got $(cat "$TMP/line12.json"))"

echo ""
echo "13. Bad flags: exit 2 before any run"
OUT=$(STATECHART="$STUB_B3" bash "$SCRIPT" --purpose probe "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$TMP/out13" 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "purpose" && [ ! -e "$TMP/out13" ] && ok "bad --purpose" || nok "bad --purpose (got $RC: $OUT)"
OUT=$(STATECHART="$STUB_B3" bash "$SCRIPT" --feature-dir "$TMP/nope" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$TMP/out13" 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "nope" && [ ! -e "$TMP/out13" ] && ok "missing --feature-dir folder" || nok "missing --feature-dir folder (got $RC: $OUT)"
OUT=$(STATECHART="$STUB_B3" bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$TMP/out13" --purpose 2>&1); RC=$?
[ "$RC" = 2 ] && ok "flag with no value" || nok "flag with no value (got $RC: $OUT)"

echo ""
echo "14. The base alone: purpose base, no feature folder, no runs.jsonl; nothing written into the base folder"
BEFORE="$(ls "$BASE" | tr '\n' ' ')"
(cd "$BASE" && STATECHART="$STUB_B3" bash ../run-feature.sh ReportWorkingInstance.tla ReportWorkingInstance.cfg view.ts "$TMP/out14") >/dev/null 2>&1
[ "$(jget "$TMP/out14/run.json" '[r.purpose,r.featureDir,r.module]')" = '["base",null,"ReportWorkingInstance"]' ] && ok "purpose base" || nok "purpose base (got $(jget "$TMP/out14/run.json" '[r.purpose,r.featureDir,r.module]'))"
[ "$(ls "$BASE" | tr '\n' ' ')" = "$BEFORE" ] && ok "base folder unchanged" || nok "base folder unchanged"

echo ""
echo "15. statechart writes nothing: run.json still written, counts null with a reason, exit kept"
STATECHART="$STUB" bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$TMP/out15" >/dev/null 2>&1; RC=$?
[ "$RC" = 0 ] && ok "exit 0" || nok "exit 0 (got $RC)"
[ "$(jget "$TMP/out15/run.json" '[r.statesGenerated,r.countsReason,r.rulesBroken,r.exit]')" = '[null,"tlc.out is missing",null,0]' ] \
  && ok "null counts, never 0" || nok "null counts, never 0 (got $(jget "$TMP/out15/run.json" '[r.statesGenerated,r.countsReason,r.rulesBroken,r.exit]'))"

# counts_match <label> <run-dir>: run.json's states generated, distinct states and depth equal the final lines of
# its own tlc.out (commas dropped).
counts_match() {
  local label="$1" dir="$2" final depth
  final="$(grep -E '^[0-9,]+ states generated, [0-9,]+ distinct states found' "$dir/out/tlc.out" 2>/dev/null | tail -1 | sed -E 's/^([0-9,]+) states generated, ([0-9,]+) distinct.*/\1|\2/' | tr -d ', ' | tr '|' ',')"
  depth="$(grep -E '^The depth of the complete state graph search is' "$dir/out/tlc.out" 2>/dev/null | tail -1 | sed -E 's/.* is ([0-9,]+)\./\1/' | tr -d ',')"
  [ -n "$final" ] && [ "$(jget "$dir/run.json" '[r.statesGenerated,r.distinctStates,r.depth].join(",")')" = "\"$final,$depth\"" ] \
    && ok "$label: run.json counts equal tlc.out ($final, depth $depth)" \
    || nok "$label: run.json counts equal tlc.out (tlc.out $final,$depth; run.json $(jget "$dir/run.json" '[r.statesGenerated,r.distinctStates,r.depth]'))"
}

if [ "${RUN_TLC:-0}" = 1 ]; then
  echo ""
  echo "16. Real statechart: B3 and the base alone; run.json counts equal tlc.out"
  bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$TMP/out5" >/dev/null 2>&1; RC=$?
  [ "$RC" = 1 ] && ok "B3 exits 1 (a base rule breaks)" || nok "B3 exits 1 (got $RC)"
  R="$TMP/out5/out/report.md"
  grep -q "REACH_DE_AFTER_EXECUTED_UNSAVED_TEMPLATE breaks" "$R" && ok "B3 escape path reached" || nok "B3 escape path reached"
  grep -q "TypeOK, INV_LIVE, INV_CONSUME, INV_DE_CONSUME, NoDeadlock" "$R" && ok "B3 rules hold" || nok "B3 rules hold"
  counts_match "B3" "$TMP/out5"
  [ "$(jget "$TMP/out5/run.json" 'r.exit')" = 1 ] && ok "run.json exit 1" || nok "run.json exit 1"
  (cd "$BASE" && bash ../run-feature.sh ReportWorkingInstance.tla ReportWorkingInstance.cfg view.ts "$TMP/out16") >/dev/null 2>&1
  R="$TMP/out16/out/report.md"
  grep -q "INV_NOLOSS breaks" "$R" && grep -q "TypeOK, INV_LIVE, INV_CONSUME, NoDeadlock" "$R" && ok "base alone from report-editor/" || nok "base alone from report-editor/"
  [ "$(jget "$TMP/out16/run.json" '[r.purpose,r.rulesBroken.map(x=>x.name).join(",")]')" = '["base","INV_NOLOSS,INV_ASK"]' ] && ok "base run.json" || nok "base run.json"
  counts_match "base" "$TMP/out16"
  [ "$(jget "$TMP/out16/run.json" 'r.featureRulesBroken')" = '[]' ] && ok "base run: featureRulesBroken []" || nok "base run: featureRulesBroken (got $(jget "$TMP/out16/run.json" 'r.featureRulesBroken'))"

  echo ""
  echo "17. Real statechart on a module in <feature-dir>/model/: featureDir inferred, pointer appended, counts equal tlc.out"
  MAIN17="$TMP/main17"; FD17="$MAIN17/output/qa-test-plan/DEMO-2"
  mkdir -p "$FD17/model" && cp "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$B3/view-de.ts" "$FD17/model/"
  QA_SKILLS_MAIN_ROOT="$MAIN17" bash "$SCRIPT" "$FD17/model/DerivedElementsOnBase.tla" "$FD17/model/DerivedElementsOnBase.cfg" "$FD17/model/view-de.ts" >/dev/null 2>"$TMP/err17"; RC=$?
  [ "$RC" = 1 ] && ok "exit 1 (a base rule breaks)" || nok "exit 1 (got $RC: $(cat "$TMP/err17"))"
  RUN17="$(ls -d "$MAIN17"/output/qa-test-plan/models/DerivedElementsOnBase/*/ 2>/dev/null | head -1)"; RUN17="${RUN17%/}"
  [ "$(jget "$RUN17/run.json" '[r.purpose,r.featureDir]')" = '["check","output/qa-test-plan/DEMO-2"]' ] \
    && ok "featureDir inferred from model/" || nok "featureDir inferred from model/ (got $(jget "$RUN17/run.json" '[r.purpose,r.featureDir]'))"
  counts_match "feature-dir B3" "$RUN17"
  LINES17=$(wc -l < "$FD17/formal/runs.jsonl" 2>/dev/null | tr -d ' ')
  head -1 "$FD17/formal/runs.jsonl" > "$TMP/line17.json" 2>/dev/null
  [ "$LINES17" = 1 ] && [ "$(jget "$TMP/line17.json" '[r.purpose,r.run,r.featureRulesBroken]')" = "[\"check\",\"output/qa-test-plan/models/DerivedElementsOnBase/$(basename "$RUN17")/run.json\",[]]" ] \
    && ok "one pointer: check, names the run, no feature rule" || nok "pointer (got $LINES17 lines: $(cat "$TMP/line17.json"))"
fi

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
