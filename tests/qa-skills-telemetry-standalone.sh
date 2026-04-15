#!/usr/bin/env bash
# tests/qa-skills-telemetry-standalone.sh — Tests for bin/qa-skills-telemetry
# Run: bash tests/qa-skills-telemetry-standalone.sh
set -uo pipefail

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN="$SCRIPT_DIR/bin/qa-skills-telemetry"

# ── Setup: temp home dir for all tests ───────────────────────────────────────
MOCK_HOME=$(mktemp -d)
cleanup() { rm -rf "$MOCK_HOME" /tmp/.qa-skills-tel-test-* 2>/dev/null; }
trap cleanup EXIT
MOCK_QA_HOME="$MOCK_HOME/.qa-skills"
mkdir -p "$MOCK_QA_HOME"

# ── Test 1: Skips when QA_SKILLS_TELEMETRY=off ──────────────────────────────
echo ""
echo "=== 1. Skips when QA_SKILLS_TELEMETRY=off ==="
LOG="$MOCK_QA_HOME/telemetry.jsonl"
rm -f "$LOG"
QA_SKILLS_TELEMETRY=off QA_SKILLS_HOME="$MOCK_QA_HOME" "$BIN" "test-skill" "success" 2>/dev/null || true
if [ ! -f "$LOG" ] || [ ! -s "$LOG" ]; then
  ok "no event written when telemetry=off"
else
  nok "no event written when telemetry=off (file exists with content)"
fi

# ── Test 2: Writes JSONL with all 7 fields when on ─────────────────────────
echo ""
echo "=== 2. Writes JSONL with all 7 fields when on ==="
rm -f "$LOG"
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" "$BIN" "rca" "success" 2>/dev/null || true
if [ -f "$LOG" ] && [ -s "$LOG" ]; then
  ok "event written when telemetry=on"
else
  nok "event written when telemetry=on"
fi
LINE=$(cat "$LOG" 2>/dev/null || echo "")
FIELD_PASS=true
for FIELD in '"skill":"rca"' '"status":"success"' '"duration_ms":' '"ts":' '"version":' '"os":' '"invocation_source":'; do
  if ! echo "$LINE" | grep -q "$FIELD"; then
    nok "event contains $FIELD (got: $LINE)"
    FIELD_PASS=false
  fi
done
[ "$FIELD_PASS" = true ] && ok "event contains all 7 fields"

# ── Test 3: Missing start-time temp file -> duration_ms=0 ───────────────────
echo ""
echo "=== 3. Missing start-time temp file -> duration_ms=0 ==="
rm -f "$LOG" /tmp/.qa-skills-tel-nofile 2>/dev/null
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" "$BIN" "nofile" "success" 2>/dev/null || true
LINE=$(cat "$LOG" 2>/dev/null || echo "")
if echo "$LINE" | grep -q '"duration_ms":0'; then
  ok "duration_ms=0 when temp file missing"
else
  nok "duration_ms=0 when temp file missing (got: $LINE)"
fi

# ── Test 4: Start-time file present -> duration_ms > 0 ─────────────────────
echo ""
echo "=== 4. Start-time file present -> duration_ms > 0 ==="
rm -f "$LOG"
# Write a timestamp 200ms in the past
START_MS=$(python3 -c 'import time; print(int(time.time()*1000) - 200)' 2>/dev/null || echo "$(( $(date +%s) * 1000 - 200 ))")
echo "$START_MS" > /tmp/.qa-skills-tel-test-dur
sleep 0.1
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" "$BIN" "test-dur" "success" 2>/dev/null || true
LINE=$(cat "$LOG" 2>/dev/null || echo "")
# Extract duration_ms value
DUR=$(echo "$LINE" | grep -o '"duration_ms":[0-9]*' | grep -o '[0-9]*$')
if [ -n "$DUR" ] && [ "$DUR" -gt 0 ] 2>/dev/null; then
  ok "duration_ms > 0 when temp file present (got: ${DUR}ms)"
else
  nok "duration_ms > 0 when temp file present (got: $LINE)"
fi

# ── Test 5: Cleans up temp file after run ───────────────────────────────────
echo ""
echo "=== 5. Cleans up temp file after run ==="
echo "12345" > /tmp/.qa-skills-tel-test-cleanup
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" "$BIN" "test-cleanup" "success" 2>/dev/null || true
if [ ! -f /tmp/.qa-skills-tel-test-cleanup ]; then
  ok "temp file cleaned up"
else
  nok "temp file not cleaned up"
fi

# ── Test 6: Non-numeric start-time -> duration_ms=0 ────────────────────────
echo ""
echo "=== 6. Non-numeric start-time -> duration_ms=0 ==="
rm -f "$LOG"
echo "not_a_number" > /tmp/.qa-skills-tel-test-nan
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" "$BIN" "test-nan" "success" 2>/dev/null || true
LINE=$(cat "$LOG" 2>/dev/null || echo "")
if echo "$LINE" | grep -q '"duration_ms":0'; then
  ok "duration_ms=0 when temp file has non-numeric content"
else
  nok "duration_ms=0 when temp file has non-numeric content (got: $LINE)"
fi

# ── Test 7: Missing skill arg -> exit 0, no write ──────────────────────────
echo ""
echo "=== 7. Missing skill arg -> exit 0, no write ==="
rm -f "$LOG"
EXIT_CODE=0
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" "$BIN" 2>/dev/null || EXIT_CODE=$?
if [ "$EXIT_CODE" -eq 0 ]; then
  ok "exits 0 on missing skill arg"
else
  nok "exits 0 on missing skill arg (got exit $EXIT_CODE)"
fi
if [ ! -f "$LOG" ] || [ ! -s "$LOG" ]; then
  ok "no event written on missing skill arg"
else
  nok "no event written on missing skill arg (file exists with content)"
fi

# ── Test 8: Never fails on read-only dir ────────────────────────────────────
echo ""
echo "=== 8. Never fails on read-only dir (exit 0) ==="
READONLY_DIR=$(mktemp -d)
chmod 555 "$READONLY_DIR"
EXIT_CODE=0
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$READONLY_DIR" "$BIN" "rca" "success" 2>/dev/null || EXIT_CODE=$?
chmod 755 "$READONLY_DIR"
rm -rf "$READONLY_DIR"
if [ "$EXIT_CODE" -eq 0 ]; then
  ok "exits 0 even when dir is read-only"
else
  nok "exits 0 even when dir is read-only (got exit $EXIT_CODE)"
fi

# ── Test 9: Creates parent dir if missing ───────────────────────────────────
echo ""
echo "=== 9. Creates parent dir if missing ==="
MISSING_DIR="$MOCK_HOME/newdir/.qa-skills"
rm -rf "$MISSING_DIR"
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MISSING_DIR" "$BIN" "rca" "success" 2>/dev/null || true
if [ -f "$MISSING_DIR/telemetry.jsonl" ]; then
  ok "creates parent dir and writes log"
else
  nok "creates parent dir and writes log"
fi

# ── Test 10: Log rotation trims to cap ──────────────────────────────────────
echo ""
echo "=== 10. Log rotation trims JSONL when over cap ==="
ROT_DIR="$MOCK_HOME/rot/.qa-skills"
mkdir -p "$ROT_DIR"
ROT_LOG="$ROT_DIR/telemetry.jsonl"
rm -f "$ROT_LOG"
# Write 10002 lines to exceed 10k cap
for i in $(seq 1 10002); do echo '{"ts":"t","skill":"s","duration_ms":1,"status":"ok","version":"1","os":"mac","invocation_source":"test"}' >> "$ROT_LOG"; done
# Run telemetry to trigger rotation
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$ROT_DIR" "$BIN" "rca" "success" 2>/dev/null || true
COUNT=$(wc -l < "$ROT_LOG" | tr -d ' ')
# After rotation: 10000 (kept) + 1 (new event) = 10001
if [ "$COUNT" -le 10001 ]; then
  ok "log rotated ($COUNT lines after rotation + new event)"
else
  nok "log rotated (got $COUNT lines, expected <= 10001)"
fi

# ── Test 11: Background curl (fire-and-forget) ──────────────────────────────
echo ""
echo "=== 11. Background curl (fire-and-forget, returns <3s) ==="
MOCK_CURL_DIR=$(mktemp -d)
cat > "$MOCK_CURL_DIR/curl" << 'CURLEOF'
#!/usr/bin/env bash
sleep 5
CURLEOF
chmod +x "$MOCK_CURL_DIR/curl"
START=$(date +%s)
PATH="$MOCK_CURL_DIR:$PATH" QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" \
  QA_SKILLS_TELEMETRY_URL="http://fake.test/telemetry" \
  "$BIN" "rca" "success" 2>/dev/null || true
END=$(date +%s)
ELAPSED=$(( END - START ))
rm -rf "$MOCK_CURL_DIR"
if [ "$ELAPSED" -lt 3 ]; then
  ok "curl runs in background (returned in ${ELAPSED}s)"
else
  nok "curl runs in background (took ${ELAPSED}s, should be <3s)"
fi

# ── Test 11b: curl includes auth headers when SUPABASE_PUBLISHABLE_KEY set ───
echo ""
echo "=== 11b. curl includes apikey + Authorization headers when SUPABASE_PUBLISHABLE_KEY set ==="
AUTH_CURL_DIR=$(mktemp -d)
AUTH_ARGS_LOG="$AUTH_CURL_DIR/args.log"
cat > "$AUTH_CURL_DIR/curl" << CURLEOF
#!/usr/bin/env bash
echo "\$@" >> "$AUTH_ARGS_LOG"
# drain stdin so caller's pipe closes cleanly
cat > /dev/null
exit 0
CURLEOF
chmod +x "$AUTH_CURL_DIR/curl"
PATH="$AUTH_CURL_DIR:$PATH" QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" \
  QA_SKILLS_TELEMETRY_URL="http://fake.test/telemetry" \
  SUPABASE_PUBLISHABLE_KEY="sb_publishable_test_xyz" \
  "$BIN" "rca" "success" 2>/dev/null || true
# background curl — give it a beat to write the log
sleep 2
ARGS=$(cat "$AUTH_ARGS_LOG" 2>/dev/null || echo "")
if echo "$ARGS" | grep -q "apikey: sb_publishable_test_xyz" && \
   echo "$ARGS" | grep -q "Authorization: Bearer sb_publishable_test_xyz"; then
  ok "curl invoked with apikey + Authorization headers (publishable)"
else
  nok "curl invoked with apikey + Authorization headers (publishable) (got: $ARGS)"
fi
rm -rf "$AUTH_CURL_DIR"
unset SUPABASE_PUBLISHABLE_KEY

# ── Test 11c: legacy SUPABASE_ANON_KEY still works when publishable unset ────
echo ""
echo "=== 11c. legacy SUPABASE_ANON_KEY used when SUPABASE_PUBLISHABLE_KEY unset ==="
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
  "$BIN" "rca" "success" 2>/dev/null || true
sleep 2
ARGS=$(cat "$LEGACY_ARGS_LOG" 2>/dev/null || echo "")
if echo "$ARGS" | grep -q "apikey: legacy-anon-jwt"; then
  ok "curl uses legacy SUPABASE_ANON_KEY when publishable unset"
else
  nok "curl uses legacy SUPABASE_ANON_KEY when publishable unset (got: $ARGS)"
fi
rm -rf "$LEGACY_CURL_DIR"
unset SUPABASE_ANON_KEY

# ── Test 11d: curl omits auth headers when no key set ────────────────────────
echo ""
echo "=== 11d. curl omits auth headers when no key env vars are set ==="
NOAUTH_CURL_DIR=$(mktemp -d)
NOAUTH_ARGS_LOG="$NOAUTH_CURL_DIR/args.log"
cat > "$NOAUTH_CURL_DIR/curl" << CURLEOF
#!/usr/bin/env bash
echo "\$@" >> "$NOAUTH_ARGS_LOG"
cat > /dev/null
exit 0
CURLEOF
chmod +x "$NOAUTH_CURL_DIR/curl"
unset SUPABASE_PUBLISHABLE_KEY SUPABASE_ANON_KEY
PATH="$NOAUTH_CURL_DIR:$PATH" QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" \
  QA_SKILLS_TELEMETRY_URL="http://fake.test/telemetry" \
  "$BIN" "rca" "success" 2>/dev/null || true
sleep 2
ARGS=$(cat "$NOAUTH_ARGS_LOG" 2>/dev/null || echo "")
if ! echo "$ARGS" | grep -q "apikey:" && ! echo "$ARGS" | grep -q "Authorization:"; then
  ok "curl omits auth headers when no key set"
else
  nok "curl omits auth headers when no key set (got: $ARGS)"
fi
rm -rf "$NOAUTH_CURL_DIR"

# ── Test 12: Schema sync with _record_telemetry ─────────────────────────────
echo ""
echo "=== 12. Schema sync: JSON keys match _record_telemetry output ==="
# Generate events from both paths and compare keys
rm -f "$MOCK_QA_HOME/telemetry.jsonl"

# Path 1: standalone script
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" "$BIN" "sync-test" "success" 2>/dev/null || true
STANDALONE_LINE=$(tail -1 "$MOCK_QA_HOME/telemetry.jsonl" 2>/dev/null || echo "")
STANDALONE_KEYS=$(echo "$STANDALONE_LINE" | grep -o '"[^"]*":' | sort)

# Path 2: inline _record_telemetry (source bin/qa-skills)
_QA_SKILLS_TEST_SOURCE=1 source "$SCRIPT_DIR/bin/qa-skills" 2>/dev/null || true
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" _record_telemetry "sync-test" "1000" "success" || true
CLI_LINE=$(tail -1 "$MOCK_QA_HOME/telemetry.jsonl" 2>/dev/null || echo "")
CLI_KEYS=$(echo "$CLI_LINE" | grep -o '"[^"]*":' | sort)

# Standalone has all CLI keys (it may have extra: invocation_source)
MISSING=false
for KEY in $CLI_KEYS; do
  if ! echo "$STANDALONE_KEYS" | grep -q "$KEY"; then
    nok "standalone missing key: $KEY"
    MISSING=true
  fi
done
if [ "$MISSING" = false ]; then
  ok "standalone contains all keys from _record_telemetry (+ invocation_source)"
else
  echo "  Standalone keys: $STANDALONE_KEYS"
  echo "  CLI keys: $CLI_KEYS"
fi

# ── Test 13: Default invocation_source is 'skill-tool' ─────────────────────
echo ""
echo "=== 13. Default invocation_source is 'skill-tool' ==="
rm -f "$MOCK_QA_HOME/telemetry.jsonl"
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" "$BIN" "rca" "success" 2>/dev/null || true
LINE=$(tail -1 "$MOCK_QA_HOME/telemetry.jsonl" 2>/dev/null || echo "")
if echo "$LINE" | grep -q '"invocation_source":"skill-tool"'; then
  ok "default invocation_source is 'skill-tool'"
else
  nok "default invocation_source is 'skill-tool' (got: $LINE)"
fi

# ── Test 14: --source flag overrides invocation_source ──────────────────────
echo ""
echo "=== 14. --source flag overrides invocation_source ==="
rm -f "$MOCK_QA_HOME/telemetry.jsonl"
QA_SKILLS_TELEMETRY=on QA_SKILLS_HOME="$MOCK_QA_HOME" "$BIN" "rca" "success" --source "cli" 2>/dev/null || true
LINE=$(tail -1 "$MOCK_QA_HOME/telemetry.jsonl" 2>/dev/null || echo "")
if echo "$LINE" | grep -q '"invocation_source":"cli"'; then
  ok "--source flag sets invocation_source to 'cli'"
else
  nok "--source flag sets invocation_source to 'cli' (got: $LINE)"
fi

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ] && exit 0 || exit 1
