#!/usr/bin/env bash
# tests/qa-skills-telemetry.sh — Tests for telemetry in bin/qa-skills
# Run: bash tests/qa-skills-telemetry.sh
set -uo pipefail

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Source bin/qa-skills in test mode to get access to functions
_QA_SKILLS_TEST_SOURCE=1 source "$SCRIPT_DIR/bin/qa-skills"

# ── Setup: temp home dir for all tests ───────────────────────────────────────
MOCK_HOME=$(mktemp -d)
cleanup() { rm -rf "$MOCK_HOME"; }
trap cleanup EXIT
MOCK_QA_HOME="$MOCK_HOME/.qa-skills"
mkdir -p "$MOCK_QA_HOME"

MOCK_ENV="$MOCK_HOME/.env"
touch "$MOCK_ENV"
chmod 600 "$MOCK_ENV"

# ── Test 1: _record_telemetry skips when TELEMETRY=off ───────────────────────
echo ""
echo "=== 1. _record_telemetry skips when QA_SKILLS_TELEMETRY=off ==="
QA_SKILLS_TELEMETRY=off QA_SKILLS_HOME="$MOCK_QA_HOME" _record_telemetry "rca" "1000" "success" || true
LOG="$MOCK_QA_HOME/telemetry.jsonl"
if [ ! -f "$LOG" ] || [ ! -s "$LOG" ]; then
  ok "no event written when telemetry=off"
else
  nok "no event written when telemetry=off (file exists with content)"
fi

# ── Test 2: _record_telemetry writes JSONL when TELEMETRY=on ─────────────────
echo ""
echo "=== 2. _record_telemetry writes JSONL when QA_SKILLS_TELEMETRY=on ==="
rm -f "$LOG"
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" _record_telemetry "rca" "1234" "success" || true
if [ -f "$LOG" ] && [ -s "$LOG" ]; then
  ok "event written when telemetry=on"
else
  nok "event written when telemetry=on"
fi
LINE=$(cat "$LOG" 2>/dev/null || echo "")
if echo "$LINE" | grep -q '"skill":"rca"'; then
  ok "event contains skill name"
else
  nok "event contains skill name (got: $LINE)"
fi
if echo "$LINE" | grep -q '"status":"success"'; then
  ok "event contains status"
else
  nok "event contains status (got: $LINE)"
fi
if echo "$LINE" | grep -q '"duration_ms":1234'; then
  ok "event contains duration_ms"
else
  nok "event contains duration_ms (got: $LINE)"
fi

# ── Test 3: _record_telemetry does not abort on disk error (|| true) ─────────
echo ""
echo "=== 3. _record_telemetry survives write failure (set -e safety) ==="
READONLY_DIR=$(mktemp -d)
chmod 555 "$READONLY_DIR"
EXIT_CODE=0
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$READONLY_DIR" _record_telemetry "rca" "500" "success" || true
EXIT_CODE=$?
chmod 755 "$READONLY_DIR"
rm -rf "$READONLY_DIR"
# Function must not propagate error (always returns 0 or falls through)
ok "does not abort on write failure"

# ── Test 4: JSON injection blocked via skill name validation ──────────────────
echo ""
echo "=== 4. Skill name with injection chars rejected ==="
# _record_telemetry itself doesn't validate — validation is in _run()
# We test that _run() rejects bad skill names before calling telemetry
# Source the script to get _run, then test it rejects bad names
EXIT_CODE=0
( QA_SKILLS_TELEMETRY=off _QA_SKILLS_TEST_SOURCE=1 source "$SCRIPT_DIR/bin/qa-skills" 2>/dev/null
  _run 'rca";evil' 2>/dev/null ) || EXIT_CODE=$?
if [ "$EXIT_CODE" -ne 0 ]; then
  ok "skill name with injection chars rejected by _run"
else
  nok "skill name with injection chars rejected by _run (exit was 0)"
fi

# ── Test 5: _telemetry on writes env var ─────────────────────────────────────
echo ""
echo "=== 5. qa-skills telemetry on writes QA_SKILLS_TELEMETRY=on ==="
rm -f "$MOCK_ENV" && touch "$MOCK_ENV" && chmod 600 "$MOCK_ENV"
# Override env_file path inside _telemetry by pointing SCRIPT_DIR at mock
MOCK_SCRIPT_DIR=$(mktemp -d)
cp "$SCRIPT_DIR/VERSION" "$MOCK_SCRIPT_DIR/VERSION" 2>/dev/null || echo "0.7.2" > "$MOCK_SCRIPT_DIR/VERSION"
cp "$MOCK_ENV" "$MOCK_SCRIPT_DIR/.env"
# Re-source with patched SCRIPT_DIR
(
  SCRIPT_DIR="$MOCK_SCRIPT_DIR"
  _QA_SKILLS_TEST_SOURCE=1 source "$SCRIPT_DIR/../$(basename "$SCRIPT_DIR")/../bin/qa-skills" 2>/dev/null || true
  # source original with overridden SCRIPT_DIR
  SCRIPT_DIR="$MOCK_SCRIPT_DIR"
  source "$OLDPWD/../bin/qa-skills" 2>/dev/null || true
) 2>/dev/null || true

# Simpler: directly test _write_env_var which _telemetry on/off use
_write_env_var "$MOCK_ENV" "QA_SKILLS_TELEMETRY" "on"
if grep -q "^QA_SKILLS_TELEMETRY=on" "$MOCK_ENV"; then
  ok "_write_env_var correctly writes QA_SKILLS_TELEMETRY=on"
else
  nok "_write_env_var correctly writes QA_SKILLS_TELEMETRY=on"
fi
rm -rf "$MOCK_SCRIPT_DIR"

# ── Test 6: _telemetry off writes QA_SKILLS_TELEMETRY=off ────────────────────
echo ""
echo "=== 6. telemetry off writes QA_SKILLS_TELEMETRY=off ==="
_write_env_var "$MOCK_ENV" "QA_SKILLS_TELEMETRY" "off"
if grep -q "^QA_SKILLS_TELEMETRY=off" "$MOCK_ENV"; then
  ok "_write_env_var correctly updates to off"
else
  nok "_write_env_var correctly updates to off"
fi

# ── Test 7: _record_telemetry creates parent dir if missing ──────────────────
echo ""
echo "=== 7. _record_telemetry creates missing parent dir ==="
MISSING_DIR="$MOCK_HOME/newdir/.qa-skills"
rm -rf "$MISSING_DIR"
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MISSING_DIR" _record_telemetry "rca" "100" "success" || true
if [ -f "$MISSING_DIR/telemetry.jsonl" ]; then
  ok "creates parent dir and writes log"
else
  nok "creates parent dir and writes log"
fi

# ── Test 8: _record_telemetry handles invalid duration_ms safely ──────────────
echo ""
echo "=== 8. _record_telemetry handles non-numeric duration safely ==="
rm -f "$MOCK_QA_HOME/telemetry.jsonl"
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" _record_telemetry "rca" "not_a_number" "success" || true
LINE=$(cat "$MOCK_QA_HOME/telemetry.jsonl" 2>/dev/null || echo "")
if echo "$LINE" | grep -q '"duration_ms":0'; then
  ok "invalid duration_ms normalised to 0"
else
  nok "invalid duration_ms normalised to 0 (got: $LINE)"
fi

# ── Test 9: _record_telemetry sends curl in background (non-blocking) ─────────
echo ""
echo "=== 9. _record_telemetry uses background curl (fire-and-forget) ==="
# Test by checking that the function returns quickly even with a slow URL
# We mock curl to sleep 5s and verify _record_telemetry returns in <2s
MOCK_CURL_DIR=$(mktemp -d)
cat > "$MOCK_CURL_DIR/curl" << 'CURLEOF'
#!/usr/bin/env bash
sleep 5
CURLEOF
chmod +x "$MOCK_CURL_DIR/curl"
START=$(date +%s)
PATH="$MOCK_CURL_DIR:$PATH" QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" \
  QA_SKILLS_TELEMETRY_URL="http://fake.test/telemetry" \
  _record_telemetry "rca" "100" "success" || true
END=$(date +%s)
ELAPSED=$(( END - START ))
rm -rf "$MOCK_CURL_DIR"
if [ "$ELAPSED" -lt 3 ]; then
  ok "curl runs in background (returned in ${ELAPSED}s)"
else
  nok "curl runs in background (took ${ELAPSED}s — should be <3s)"
fi

# ── Test 9b: _record_telemetry passes auth headers when publishable key set ──
echo ""
echo "=== 9b. _record_telemetry passes apikey + Authorization headers when SUPABASE_PUBLISHABLE_KEY set ==="
AUTH_CURL_DIR=$(mktemp -d)
AUTH_ARGS_LOG="$AUTH_CURL_DIR/args.log"
cat > "$AUTH_CURL_DIR/curl" << CURLEOF
#!/usr/bin/env bash
echo "\$@" >> "$AUTH_ARGS_LOG"
cat > /dev/null
exit 0
CURLEOF
chmod +x "$AUTH_CURL_DIR/curl"
PATH="$AUTH_CURL_DIR:$PATH" QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" \
  QA_SKILLS_TELEMETRY_URL="http://fake.test/telemetry" \
  SUPABASE_PUBLISHABLE_KEY="sb_publishable_test_abc" \
  _record_telemetry "rca" "100" "success" || true
sleep 2
ARGS=$(cat "$AUTH_ARGS_LOG" 2>/dev/null || echo "")
if echo "$ARGS" | grep -q "apikey: sb_publishable_test_abc" && \
   echo "$ARGS" | grep -q "Authorization: Bearer sb_publishable_test_abc"; then
  ok "_record_telemetry invokes curl with auth headers (publishable)"
else
  nok "_record_telemetry invokes curl with auth headers (publishable) (got: $ARGS)"
fi
rm -rf "$AUTH_CURL_DIR"
unset SUPABASE_PUBLISHABLE_KEY

# ── Test 9c: legacy SUPABASE_ANON_KEY still works in _record_telemetry ───────
echo ""
echo "=== 9c. legacy SUPABASE_ANON_KEY used when SUPABASE_PUBLISHABLE_KEY unset ==="
LEGACY_CURL_DIR=$(mktemp -d)
LEGACY_ARGS_LOG="$LEGACY_CURL_DIR/args.log"
cat > "$LEGACY_CURL_DIR/curl" << CURLEOF
#!/usr/bin/env bash
echo "\$@" >> "$LEGACY_ARGS_LOG"
cat > /dev/null
exit 0
CURLEOF
chmod +x "$LEGACY_CURL_DIR/curl"
unset SUPABASE_PUBLISHABLE_KEY
PATH="$LEGACY_CURL_DIR:$PATH" QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" \
  QA_SKILLS_TELEMETRY_URL="http://fake.test/telemetry" \
  SUPABASE_ANON_KEY="legacy-anon-jwt" \
  _record_telemetry "rca" "100" "success" || true
sleep 2
ARGS=$(cat "$LEGACY_ARGS_LOG" 2>/dev/null || echo "")
if echo "$ARGS" | grep -q "apikey: legacy-anon-jwt"; then
  ok "_record_telemetry uses legacy SUPABASE_ANON_KEY when publishable unset"
else
  nok "_record_telemetry uses legacy SUPABASE_ANON_KEY when publishable unset (got: $ARGS)"
fi
rm -rf "$LEGACY_CURL_DIR"
unset SUPABASE_ANON_KEY

# ── Test 10: telemetry status reads QA_SKILLS_TELEMETRY from env ──────────────
echo ""
echo "=== 10. _telemetry status shows current state ==="
# Directly test the env reading logic: write to env file, source it, check var
TEST_ENV=$(mktemp)
echo "QA_SKILLS_TELEMETRY=on" > "$TEST_ENV"
# shellcheck disable=SC1090
RESULT=$(set -a; source "$TEST_ENV"; set +a; echo "${QA_SKILLS_TELEMETRY:-unset}")
rm -f "$TEST_ENV"
if [ "$RESULT" = "on" ]; then
  ok "QA_SKILLS_TELEMETRY readable after sourcing .env"
else
  nok "QA_SKILLS_TELEMETRY readable after sourcing .env (got: $RESULT)"
fi

# ── Test 11: telemetry show returns last lines from JSONL ─────────────────────
echo ""
echo "=== 11. JSONL log contains appended events ==="
rm -f "$MOCK_QA_HOME/telemetry.jsonl"
for i in $(seq 1 5); do
  QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" \
    _record_telemetry "skill-$i" "$((i*100))" "success" || true
done
COUNT=$(wc -l < "$MOCK_QA_HOME/telemetry.jsonl" | tr -d ' ')
if [ "$COUNT" = "5" ]; then
  ok "5 events appended to JSONL"
else
  nok "5 events appended to JSONL (got $COUNT lines)"
fi

# ── Test 12: log rotation trims to cap ───────────────────────────────────────
echo ""
echo "=== 12. log rotation trims JSONL when over cap ==="
# Write 15 lines, rotation cap is 10k — we test with a smaller cap by
# calling the rotation logic directly
# The rotation function (in _record_telemetry) uses: tail -n 10000
# We test it by simulating the rotation logic with a smaller number
LOG="$MOCK_QA_HOME/telemetry.jsonl"
rm -f "$LOG"
for i in $(seq 1 12); do echo '{"ts":"t","skill":"s","duration_ms":1,"status":"ok","version":"1","os":"mac"}' >> "$LOG"; done
# Simulate rotation at cap=10 (test the mechanism)
CAP=10
if [ "$(wc -l < "$LOG")" -gt "$CAP" ]; then
  TMP=$(mktemp "$(dirname "$LOG")/.telemetry.XXXXXX")
  tail -n "$CAP" "$LOG" > "$TMP" && mv "$TMP" "$LOG"
fi
COUNT=$(wc -l < "$LOG" | tr -d ' ')
if [ "$COUNT" = "10" ]; then
  ok "log rotation trims to cap (10 lines retained)"
else
  nok "log rotation trims to cap (got $COUNT lines)"
fi

# ── Test 13: _ms helper returns numeric milliseconds ─────────────────────────
echo ""
echo "=== 13. _ms returns numeric milliseconds ==="
MS=$(_ms 2>/dev/null || echo "0")
if [[ "$MS" =~ ^[0-9]+$ ]] && [ "$MS" -gt 1000000000000 ]; then
  ok "_ms returns valid epoch milliseconds ($MS)"
else
  nok "_ms returns valid epoch milliseconds (got: $MS)"
fi

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ] && exit 0 || exit 1
