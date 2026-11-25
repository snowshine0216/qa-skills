#!/usr/bin/env bash
# tests/qa_test_plan_run_trace.sh — tests for skills/qa-test-plan/references/models/run-trace.sh
# Run: bash tests/qa_test_plan_run_trace.sh   (stub java, no TLC)
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="$ROOT/skills/qa-test-plan/references/models/run-trace.sh"

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# A feature folder: the feature module on the registered base, its cfg, its observation module and a top module.
M="$TMP/feat/model"
mkdir -p "$M"
printf -- '---- MODULE Feat ----\nEXTENDS ReportWorkingInstance\n====\n' > "$M/Feat.tla"
printf -- '---- MODULE FeatObs ----\nEXTENDS Feat\n====\n' > "$M/FeatObs.tla"
printf -- '---- MODULE FeatTrace ----\nEXTENDS FeatObs\n====\n' > "$TMP/FeatTrace.tla"
printf 'SPECIFICATION Spec\nCONSTANT Prompted = FALSE\nCONSTANT MaxVer = 3\nCONSTANT ExtInit <- XExtInit\nINVARIANT TypeOK\n  INV_LIVE\nCHECK_DEADLOCK TRUE\n' > "$M/Feat.cfg"

# A stub java: records its arguments and working folder, prints a verdict line, exits STUB_EXIT.
STUB="$TMP/java-stub"
cat > "$STUB" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$PWD" "$@" > "$STUB_LOG"
echo "Error: Invariant TraceNotDone is violated."
exit "${STUB_EXIT:-12}"
EOF
chmod +x "$STUB"
export STUB_LOG="$TMP/stub-log"
export JAVA="$STUB" TLA2TOOLS="$TMP/tla2tools.jar"

echo ""
echo "1. No arguments or an unknown option: usage, exit 2"
OUT=$(bash "$SCRIPT" 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "Usage" && ok "usage, exit 2" || nok "usage, exit 2 (got $RC)"
OUT=$(bash "$SCRIPT" "$M/Feat.tla" "$M/Feat.cfg" "$TMP/FeatTrace.tla" --nope 2>&1); RC=$?
[ "$RC" = 2 ] && ok "unknown option exits 2" || nok "unknown option exits 2 (got $RC)"

echo ""
echo "2. A missing observation module, a bad --const or an existing out folder: exit 2"
mv "$M/FeatObs.tla" "$TMP/keep.tla"
OUT=$(bash "$SCRIPT" "$M/Feat.tla" "$M/Feat.cfg" "$TMP/FeatTrace.tla" --out "$TMP/o2" 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "FeatObs.tla" && ok "missing FeatObs.tla named" || nok "missing FeatObs.tla named (rc $RC: $OUT)"
mv "$TMP/keep.tla" "$M/FeatObs.tla"
OUT=$(bash "$SCRIPT" "$M/Feat.tla" "$M/Feat.cfg" "$TMP/FeatTrace.tla" --const 'MaxVer=3; rm' --out "$TMP/o2b" 2>&1); RC=$?
[ "$RC" = 2 ] && ok "bad --const refused" || nok "bad --const refused (rc $RC)"
mkdir -p "$TMP/o3"
OUT=$(bash "$SCRIPT" "$M/Feat.tla" "$M/Feat.cfg" "$TMP/FeatTrace.tla" --out "$TMP/o3" 2>&1); RC=$?
[ "$RC" = 2 ] && ok "existing out folder refused" || nok "existing out folder refused (rc $RC)"

echo ""
echo "3. Stub java: copies the modules, writes the trace cfg, runs TLC on the top module"
STDOUT=$(bash "$SCRIPT" "$M/Feat.tla" "$M/Feat.cfg" "$TMP/FeatTrace.tla" --const MaxVer=6 --out "$TMP/o4" 2>/dev/null); RC=$?
[ "$RC" = 0 ] && ok "exit 0 on a TLC verdict (exit 12)" || nok "exit 0 on a TLC verdict (got $RC)"
[ "$STDOUT" = "$TMP/o4" ] && ok "prints the out folder" || nok "prints the out folder (got $STDOUT)"
for f in ReportWorkingInstance.tla Feat.tla FeatObs.tla FeatTrace.tla FeatTrace.cfg; do
  [ -f "$TMP/o4/src/$f" ] && ok "src has $f" || nok "src has $f"
done
WANT_CFG="$(printf 'CONSTANT Prompted = FALSE\nCONSTANT ExtInit <- XExtInit\nCONSTANT MaxVer = 6\nINIT TraceInit\nNEXT TraceNext\nINVARIANT TraceNotDone')"
[ "$(cat "$TMP/o4/src/FeatTrace.cfg")" = "$WANT_CFG" ] && ok "cfg keeps constants, applies the override, checks TraceNotDone only" \
  || nok "cfg (got: $(tr '\n' ';' < "$TMP/o4/src/FeatTrace.cfg"))"
LOG="$(cat "$STUB_LOG")"
[ "$(head -1 "$STUB_LOG")" = "$TMP/o4/src" ] && ok "runs in out/src" || nok "runs in out/src"
for want in "-cp" "$TMP/tla2tools.jar" "tlc2.TLC" "-deadlock" "FeatTrace.cfg" "FeatTrace.tla"; do
  echo "$LOG" | grep -qxF -- "$want" && ok "passes $want" || nok "passes $want"
done
echo "$LOG" | grep -A1 -xF -- "-workers" | tail -1 | grep -qx 1 && ok "one worker (BFS gives the shortest witness)" || nok "one worker (BFS gives the shortest witness)"
grep -q "TraceNotDone is violated" "$TMP/o4/tlc.out" && ok "TLC output in tlc.out" || nok "TLC output in tlc.out"

echo ""
echo "4. Witness mode names: --init, --next, --invariant"
bash "$SCRIPT" "$M/Feat.tla" "$M/Feat.cfg" "$TMP/FeatTrace.tla" --init WitnessInit --next WitnessNext --invariant INV_X --out "$TMP/o5" >/dev/null 2>&1
grep -qx 'INIT WitnessInit' "$TMP/o5/src/FeatTrace.cfg" && grep -qx 'NEXT WitnessNext' "$TMP/o5/src/FeatTrace.cfg" \
  && grep -qx 'INVARIANT INV_X' "$TMP/o5/src/FeatTrace.cfg" && ok "cfg uses the given names" || nok "cfg uses the given names"

echo ""
echo "5. TLC with no verdict (exit 75): exit 1 with the end of its output"
OUT=$(STUB_EXIT=75 bash "$SCRIPT" "$M/Feat.tla" "$M/Feat.cfg" "$TMP/FeatTrace.tla" --out "$TMP/o6" 2>&1); RC=$?
[ "$RC" = 1 ] && echo "$OUT" | grep -q "TraceNotDone" && ok "exit 1, shows TLC output" || nok "exit 1, shows TLC output (got $RC)"

echo ""
echo "6. No out folder: under the main checkout's output/qa-test-plan/models/<Feature>/<stamp>-trace"
MAIN="$TMP/main"
STDOUT=$(QA_SKILLS_MAIN_ROOT="$MAIN" bash "$SCRIPT" "$M/Feat.tla" "$M/Feat.cfg" "$TMP/FeatTrace.tla" 2>/dev/null); RC=$?
[ "$RC" = 0 ] && ok "exit 0" || nok "exit 0 (got $RC)"
case "$STDOUT" in
  "$MAIN"/output/qa-test-plan/models/Feat/*-trace) ok "out folder under the main root" ;;
  *) nok "out folder under the main root (got $STDOUT)" ;;
esac

echo ""
echo "7. --name labels the default out folder (a hyphen is fine), a bad label exits 2"
STDOUT=$(QA_SKILLS_MAIN_ROOT="$MAIN" bash "$SCRIPT" "$M/Feat.tla" "$M/Feat.cfg" "$TMP/FeatTrace.tla" --name trace-p4 2>/dev/null); RC=$?
case "$STDOUT" in
  "$MAIN"/output/qa-test-plan/models/Feat/*-trace-p4) ok "labelled out folder" ;;
  *) nok "labelled out folder (rc $RC, got $STDOUT)" ;;
esac
OUT=$(bash "$SCRIPT" "$M/Feat.tla" "$M/Feat.cfg" "$TMP/FeatTrace.tla" --name '../x' --out "$TMP/o7" 2>&1); RC=$?
[ "$RC" = 2 ] && ok "bad label refused" || nok "bad label refused (rc $RC)"

echo ""
echo "8. A multi-line CONSTANTS block: --const drops the indented line it overrides"
M8="$TMP/feat8/model"
mkdir -p "$M8"
cp "$M/Feat.tla" "$M/FeatObs.tla" "$M8/"
printf 'SPECIFICATION Spec\nCONSTANTS\n  Prompted = FALSE\n  MaxVer = 3\n\tExtInit <- XExtInit\nINVARIANT TypeOK\n' > "$M8/Feat.cfg"
bash "$SCRIPT" "$M8/Feat.tla" "$M8/Feat.cfg" "$TMP/FeatTrace.tla" --const MaxVer=6 --const ExtInit=Y --out "$TMP/o8" >/dev/null 2>&1
WANT_CFG8="$(printf 'CONSTANTS\n  Prompted = FALSE\nCONSTANT MaxVer = 6\nCONSTANT ExtInit = Y\nINIT TraceInit\nNEXT TraceNext\nINVARIANT TraceNotDone')"
[ "$(cat "$TMP/o8/src/FeatTrace.cfg")" = "$WANT_CFG8" ] && ok "indented overridden constants removed, others kept" \
  || nok "indented overridden constants (got: $(tr '\n' ';' < "$TMP/o8/src/FeatTrace.cfg"))"

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
