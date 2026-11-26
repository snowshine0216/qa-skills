#!/usr/bin/env bash
# tests/qa_test_plan_run_tlc.sh — tests for skills/qa-test-plan/references/models/run-tlc.sh
# Run: bash tests/qa_test_plan_run_tlc.sh   (stub java, no TLC)
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="$ROOT/skills/qa-test-plan/references/models/run-tlc.sh"

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

M="$TMP/feat/model"
mkdir -p "$M"
printf -- '---- MODULE Feat ----\nEXTENDS ReportWorkingInstance\n====\n' > "$M/Feat.tla"
printf 'SPECIFICATION Spec\nCONSTANT Q4 = FALSE\nINVARIANT TypeOK\n' > "$TMP/combo-2.cfg"

# A stub java: records its arguments and working folder, prints a verdict line, exits STUB_EXIT.
STUB="$TMP/java-stub"
cat > "$STUB" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$PWD" "$@" > "$STUB_LOG"
echo "Error: Invariant TypeOK is violated."
exit "${STUB_EXIT:-12}"
EOF
chmod +x "$STUB"
export STUB_LOG="$TMP/stub-log"
export JAVA="$STUB" TLA2TOOLS="$TMP/tla2tools.jar"

echo ""
echo "1. Wrong arguments, a missing file or an existing out folder: exit 2"
OUT=$(bash "$SCRIPT" 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "Usage" && ok "usage, exit 2" || nok "usage, exit 2 (got $RC)"
OUT=$(bash "$SCRIPT" "$M/Feat.tla" "$TMP/none.cfg" "$TMP/o1" 2>&1); RC=$?
[ "$RC" = 2 ] && echo "$OUT" | grep -q "none.cfg" && ok "missing cfg named" || nok "missing cfg named (rc $RC)"
mkdir -p "$TMP/o2"
OUT=$(bash "$SCRIPT" "$M/Feat.tla" "$TMP/combo-2.cfg" "$TMP/o2" 2>&1); RC=$?
[ "$RC" = 2 ] && ok "existing out folder refused" || nok "existing out folder refused (rc $RC)"

echo ""
echo "2. Stub java: copies the base, the module and the cfg as written, runs TLC on them"
bash "$SCRIPT" "$M/Feat.tla" "$TMP/combo-2.cfg" "$TMP/o3" >/dev/null 2>&1; RC=$?
[ "$RC" = 0 ] && ok "exit 0 on a TLC verdict (exit 12)" || nok "exit 0 on a TLC verdict (got $RC)"
for f in ReportWorkingInstance.tla Feat.tla combo-2.cfg; do
  [ -f "$TMP/o3/src/$f" ] && ok "src has $f" || nok "src has $f"
done
cmp -s "$TMP/combo-2.cfg" "$TMP/o3/src/combo-2.cfg" && ok "cfg copied unchanged" || nok "cfg copied unchanged"
LOG="$(cat "$STUB_LOG")"
[ "$(head -1 "$STUB_LOG")" = "$TMP/o3/src" ] && ok "runs in out/src" || nok "runs in out/src"
for want in "-cp" "$TMP/tla2tools.jar" "tlc2.TLC" "combo-2.cfg" "Feat.tla"; do
  echo "$LOG" | grep -qxF -- "$want" && ok "passes $want" || nok "passes $want"
done
echo "$LOG" | grep -qxF -- "-continue" && nok "no -continue" || ok "no -continue"
echo "$LOG" | grep -qxF -- "-deadlock" && nok "deadlock check left to the cfg" || ok "deadlock check left to the cfg"
echo "$LOG" | grep -A1 -xF -- "-workers" | tail -1 | grep -qx 1 && ok "one worker (shortest paths)" || nok "one worker (shortest paths)"
grep -q "TypeOK is violated" "$TMP/o3/tlc.out" && ok "TLC output in tlc.out" || nok "TLC output in tlc.out"

echo ""
echo "3. TLC_WORKERS sets the workers; exit 0 and 11 are verdicts too"
TLC_WORKERS=4 STUB_EXIT=0 bash "$SCRIPT" "$M/Feat.tla" "$TMP/combo-2.cfg" "$TMP/o4" >/dev/null 2>&1; RC=$?
[ "$RC" = 0 ] && grep -A1 -xF -- "-workers" "$STUB_LOG" | tail -1 | grep -qx 4 && ok "exit 0, 4 workers" || nok "exit 0, 4 workers (rc $RC)"
STUB_EXIT=11 bash "$SCRIPT" "$M/Feat.tla" "$TMP/combo-2.cfg" "$TMP/o5" >/dev/null 2>&1; RC=$?
[ "$RC" = 0 ] && ok "deadlock (exit 11) is a verdict" || nok "deadlock (exit 11) is a verdict (rc $RC)"

echo ""
echo "4. TLC with no verdict (exit 255): exit 1 with the end of its output"
OUT=$(STUB_EXIT=255 bash "$SCRIPT" "$M/Feat.tla" "$TMP/combo-2.cfg" "$TMP/o6" 2>&1); RC=$?
[ "$RC" = 1 ] && echo "$OUT" | grep -q "TypeOK" && ok "exit 1, shows TLC output" || nok "exit 1, shows TLC output (got $RC)"

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
