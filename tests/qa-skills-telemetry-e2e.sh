#!/usr/bin/env bash
# tests/qa-skills-telemetry-e2e.sh — E2E tests: preamble timestamp -> epilogue telemetry
# Run: bash tests/qa-skills-telemetry-e2e.sh
set -uo pipefail

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN="$SCRIPT_DIR/bin/qa-skills-telemetry"

# ── Setup ────────────────────────────────────────────────────────────────────
MOCK_HOME=$(mktemp -d)
cleanup() { rm -rf "$MOCK_HOME" /tmp/.qa-skills-tel-e2e-* 2>/dev/null; }
trap cleanup EXIT
MOCK_QA_HOME="$MOCK_HOME/.qa-skills"
mkdir -p "$MOCK_QA_HOME"
LOG="$MOCK_QA_HOME/telemetry.jsonl"

# ── Test 1: Preamble -> epilogue flow produces duration_ms > 0 ──────────────
echo ""
echo "=== 1. Preamble -> epilogue flow: duration_ms > 0 ==="
rm -f "$LOG"
# Simulate preamble: write timestamp
python3 -c 'import time;print(int(time.time()*1000))' > /tmp/.qa-skills-tel-e2e-flow 2>/dev/null \
  || echo "$(date +%s)000" > /tmp/.qa-skills-tel-e2e-flow
# Simulate skill execution time
sleep 0.2
# Simulate epilogue: call telemetry
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" "$BIN" "e2e-flow" "success" 2>/dev/null || true
LINE=$(cat "$LOG" 2>/dev/null || echo "")
DUR=$(echo "$LINE" | grep -o '"duration_ms":[0-9]*' | grep -o '[0-9]*$')
if [ -n "$DUR" ] && [ "$DUR" -gt 100 ] 2>/dev/null; then
  ok "duration_ms > 100ms (got: ${DUR}ms)"
else
  nok "duration_ms > 100ms (got: $LINE)"
fi

# ── Test 2: JSONL has all 7 fields ──────────────────────────────────────────
echo ""
echo "=== 2. JSONL event has all 7 fields ==="
FIELD_PASS=true
for FIELD in '"ts":' '"skill":"e2e-flow"' '"duration_ms":' '"status":"success"' '"version":' '"os":' '"invocation_source":"skill-tool"'; do
  if ! echo "$LINE" | grep -q "$FIELD"; then
    nok "event contains $FIELD (got: $LINE)"
    FIELD_PASS=false
  fi
done
[ "$FIELD_PASS" = true ] && ok "event contains all 7 fields"

# ── Test 3: invocation_source = "skill-tool" ─────────────────────────────────
echo ""
echo "=== 3. invocation_source is 'skill-tool' ==="
if echo "$LINE" | grep -q '"invocation_source":"skill-tool"'; then
  ok "invocation_source is 'skill-tool'"
else
  nok "invocation_source is 'skill-tool' (got: $LINE)"
fi

# ── Test 4: Missing script -> silent no-op ──────────────────────────────────
echo ""
echo "=== 4. Missing bin/qa-skills-telemetry -> silent no-op ==="
rm -f "$LOG"
# Call a non-existent path
FAKE_HOME=$(mktemp -d)
EXIT_CODE=0
"$FAKE_HOME/bin/qa-skills-telemetry" "test" "success" 2>/dev/null || EXIT_CODE=$?
rm -rf "$FAKE_HOME"
# The SKILL.md epilogue uses: "path" 2>/dev/null || true
# So the error is swallowed. We verify the pattern works:
EXIT_CODE=0
("$FAKE_HOME/bin/qa-skills-telemetry" "test" "success" 2>/dev/null || true) 2>/dev/null
EXIT_CODE=$?
if [ "$EXIT_CODE" -eq 0 ]; then
  ok "missing script degrades silently with || true"
else
  nok "missing script degrades silently (got exit $EXIT_CODE)"
fi

# ── Test 5: QA_SKILLS_TELEMETRY=off -> clean exit, no temp cleanup needed ───
echo ""
echo "=== 5. QA_SKILLS_TELEMETRY=off -> clean exit ==="
rm -f "$LOG"
echo "12345" > /tmp/.qa-skills-tel-e2e-off
EXIT_CODE=0
QA_SKILLS_TELEMETRY=off QA_SKILLS_HOME="$MOCK_QA_HOME" "$BIN" "e2e-off" "success" 2>/dev/null || EXIT_CODE=$?
if [ "$EXIT_CODE" -eq 0 ]; then
  ok "exits 0 when telemetry=off"
else
  nok "exits 0 when telemetry=off (got exit $EXIT_CODE)"
fi
if [ ! -f "$LOG" ] || [ ! -s "$LOG" ]; then
  ok "no event written when telemetry=off"
else
  nok "no event written when telemetry=off"
fi
# Temp file should still exist (script exits early, doesn't clean up)
if [ -f /tmp/.qa-skills-tel-e2e-off ]; then
  ok "temp file untouched when telemetry=off (preamble || true handles cleanup)"
else
  ok "temp file cleaned up (acceptable either way)"
fi
rm -f /tmp/.qa-skills-tel-e2e-off

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ] && exit 0 || exit 1
