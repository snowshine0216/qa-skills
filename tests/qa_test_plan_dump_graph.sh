#!/usr/bin/env bash
# tests/qa_test_plan_dump_graph.sh — tests for skills/qa-test-plan/references/models/dump-graph.sh
# Run: bash tests/qa_test_plan_dump_graph.sh            (stub java, no TLC)
#      RUN_TLC=1 bash tests/qa_test_plan_dump_graph.sh  (also dumps B3 with the real TLC)
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="$ROOT/skills/qa-test-plan/references/models/dump-graph.sh"
B3="$ROOT/docs/plans/2026-11-24-formal-coverage-base-model/b3-bcin-152"

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# A stub java: records its arguments and working folder, writes a tiny graph where -dump points.
STUB="$TMP/java-stub"
cat > "$STUB" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$PWD" "$@" > "$STUB_LOG"
while [ "$#" -gt 0 ]; do
  if [ "$1" = "-dump" ]; then printf 'strict digraph DiskGraph {\n1 [label="/\\\\ x = 0",style = filled]\n}\n' > "$3"; fi
  shift
done
echo "1 states generated, 1 distinct states found, 0 states left on queue."
EOF
chmod +x "$STUB"
export STUB_LOG="$TMP/stub-log"

echo ""
echo "1. No arguments: usage, exit 2"
OUT=$(bash "$SCRIPT" 2>&1); RC=$?
[ "$RC" = 2 ] && ok "exit 2" || nok "exit 2 (got $RC)"
echo "$OUT" | grep -q "Usage" && ok "prints usage" || nok "prints usage"

echo ""
echo "2. A missing input or an existing output folder: exit 2"
OUT=$(bash "$SCRIPT" "$TMP/Nope.tla" "$B3/DerivedElementsOnBase.cfg" "$TMP/o2" 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "Nope.tla" && ok "missing input named" || nok "missing input named (rc $RC)"
mkdir -p "$TMP/o3"
OUT=$(bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$TMP/o3" 2>&1); RC=$?
[ "$RC" = 2 ] && ok "existing output refused" || nok "existing output refused (rc $RC)"

echo ""
echo "3. Stub java: copies base and feature, runs TLC on the copies with the graph dump"
JAVA="$STUB" TLA2TOOLS="$TMP/tla2tools.jar" bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$TMP/o4" >/dev/null 2>&1; RC=$?
[ "$RC" = 0 ] && ok "exit 0" || nok "exit 0 (got $RC)"
for f in ReportWorkingInstance.tla DerivedElementsOnBase.tla DerivedElementsOnBase.cfg; do
  [ -f "$TMP/o4/src/$f" ] && ok "copied $f" || nok "copied $f"
done
cmp -s "$TMP/o4/src/ReportWorkingInstance.tla" "$ROOT/skills/qa-test-plan/references/models/report-editor/ReportWorkingInstance.tla" \
  && ok "base copied from report-editor/ (found by EXTENDS)" || nok "base copied from report-editor/ (found by EXTENDS)"
LOG="$(cat "$STUB_LOG" 2>/dev/null)"
[ "$(head -1 "$STUB_LOG" 2>/dev/null)" = "$TMP/o4/src" ] && ok "runs in out/src" || nok "runs in out/src"
for want in "-cp" "$TMP/tla2tools.jar" "tlc2.TLC" "-deadlock" "dot,actionlabels" "$TMP/o4/graph.dot" "DerivedElementsOnBase.cfg" "DerivedElementsOnBase.tla"; do
  echo "$LOG" | grep -qxF -- "$want" && ok "passes $want" || nok "passes $want"
done
[ -s "$TMP/o4/graph.dot" ] && ok "graph written" || nok "graph written"
# The graph needs no rules: checking them makes TLC print a trace per breaking state.
! grep -qE '^\s*(INVARIANTS?|PROPERT(Y|IES)|VIEW)\b' "$TMP/o4/src/DerivedElementsOnBase.cfg" && ok "cfg copy checks no rules and has no VIEW" || nok "cfg copy checks no rules and has no VIEW"
grep -q '^CONSTANT ExtInit <- DEExtInit' "$TMP/o4/src/DerivedElementsOnBase.cfg" && grep -q '^SPECIFICATION Spec' "$TMP/o4/src/DerivedElementsOnBase.cfg" \
  && ok "cfg copy keeps the spec and constants" || nok "cfg copy keeps the spec and constants"

echo ""
echo "3b. TLC that stops on an error after an empty queue: exit 1"
printf '#!/usr/bin/env bash\nwhile [ "$#" -gt 0 ]; do [ "$1" = "-dump" ] && echo x > "$3"; shift; done\necho "Error: Attempted to apply function to an argument not in its domain"\necho "9 states generated, 9 distinct states found, 0 states left on queue."\nexit 75\n' > "$TMP/java-err"; chmod +x "$TMP/java-err"
OUT=$(JAVA="$TMP/java-err" TLA2TOOLS="$TMP/x.jar" bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$TMP/o4b" 2>&1); RC=$?
[ "$RC" = 1 ] && ok "exit 1 despite an empty queue" || nok "exit 1 despite an empty queue (got $RC)"

echo ""
echo "3c. CHECK_DEADLOCK is dropped from the cfg copy"
printf 'SPECIFICATION Spec\nCHECK_DEADLOCK TRUE\nINVARIANT A\n  B\nCONSTANT X = 1\n' > "$TMP/D.cfg"
JAVA="$STUB" TLA2TOOLS="$TMP/x.jar" bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$TMP/D.cfg" "$TMP/o4c" >/dev/null 2>&1
[ "$(cat "$TMP/o4c/src/D.cfg" 2>/dev/null)" = "$(printf 'SPECIFICATION Spec\nCONSTANT X = 1')" ] && ok "only SPECIFICATION and CONSTANT kept" || nok "only SPECIFICATION and CONSTANT kept (got: $(tr '\n' ';' < "$TMP/o4c/src/D.cfg" 2>/dev/null))"

echo ""
echo "4. TLC that does not finish the state space: exit 1"
printf '#!/usr/bin/env bash\necho "Error: something broke"\nexit 75\n' > "$TMP/java-bad"; chmod +x "$TMP/java-bad"
OUT=$(JAVA="$TMP/java-bad" TLA2TOOLS="$TMP/x.jar" bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$TMP/o5" 2>&1); RC=$?
[ "$RC" = 1 ] && ok "exit 1" || nok "exit 1 (got $RC)"
echo "$OUT" | grep -q "something broke" && ok "shows the TLC output" || nok "shows the TLC output"

echo ""
echo "4b. No output folder: the dump lands in the main checkout's output/qa-test-plan/models/<spec>/<stamp>-graph"
MAIN="$TMP/main"
ERR=$(QA_SKILLS_MAIN_ROOT="$MAIN" JAVA="$STUB" TLA2TOOLS="$TMP/x.jar" bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" 2>&1 >/dev/null); RC=$?
[ "$RC" = 0 ] && ok "exit 0" || nok "exit 0 (got $RC: $ERR)"
RUN="$(ls -d "$MAIN"/output/qa-test-plan/models/DerivedElementsOnBase/*-DerivedElementsOnBase-graph/ 2>/dev/null | head -1)"; RUN="${RUN%/}"
[ -n "$RUN" ] && [ -s "$RUN/graph.dot" ] && ok "graph under the main root" || nok "graph under the main root"
[ -n "$RUN" ] && echo "$ERR" | grep -qF "$RUN" && ok "names the output folder" || nok "names the output folder (got: $ERR)"

echo ""
echo "4c. A module whose EXTENDS names no registered base: exit 2, no output folder"
printf -- '---- MODULE Nope ----\nEXTENDS Naturals, Elsewhere\n====\n' > "$TMP/Nope.tla"
OUT=$(JAVA="$STUB" TLA2TOOLS="$TMP/x.jar" bash "$SCRIPT" "$TMP/Nope.tla" "$B3/DerivedElementsOnBase.cfg" "$TMP/o7" 2>&1); RC=$?
[ "$RC" = 2 ] && ok "exit 2" || nok "exit 2 (got $RC: $OUT)"
echo "$OUT" | grep -q "no registered base" && ok "says no registered base" || nok "says no registered base (got: $OUT)"
[ ! -e "$TMP/o7" ] && ok "creates no output folder" || nok "creates no output folder"

echo ""
echo "4d. A candidate base (QA_MODELS_REGISTRY): warns on stderr, dumps from the entry's dir"
mkdir -p "$TMP/reg/alt"
printf -- '---- MODULE ReportWorkingInstance ----\n\\* alt copy\n====\n' > "$TMP/reg/alt/ReportWorkingInstance.tla"
node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));r.surfaces=r.surfaces.map(s=>({...s,dir:"alt",status:"candidate"}));process.stdout.write(JSON.stringify(r))' \
  "$ROOT/skills/qa-test-plan/references/models/registry.json" > "$TMP/reg/registry.json"
ERR=$(QA_MODELS_REGISTRY="$TMP/reg/registry.json" JAVA="$STUB" TLA2TOOLS="$TMP/x.jar" bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$TMP/o8" 2>&1 >/dev/null); RC=$?
[ "$RC" = 0 ] && ok "exit 0" || nok "exit 0 (got $RC: $ERR)"
echo "$ERR" | grep -q "candidate" && ok "warns about the candidate base" || nok "warns about the candidate base (got: $ERR)"
grep -q "alt copy" "$TMP/o8/src/ReportWorkingInstance.tla" 2>/dev/null && ok "base taken from the registry entry's dir" || nok "base taken from the registry entry's dir"

if [ "${RUN_TLC:-0}" = 1 ]; then
  echo ""
  echo "5. Real TLC: B3 graph"
  bash "$SCRIPT" "$B3/DerivedElementsOnBase.tla" "$B3/DerivedElementsOnBase.cfg" "$TMP/o6" >/dev/null 2>&1; RC=$?
  [ "$RC" = 0 ] && ok "exit 0" || nok "exit 0 (got $RC)"
  grep -q 'label="YouClickOKInTheDEEditor"' "$TMP/o6/graph.dot" && ok "graph has the feature steps" || nok "graph has the feature steps"
fi

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
