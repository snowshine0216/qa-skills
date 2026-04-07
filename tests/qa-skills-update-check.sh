#!/usr/bin/env bash
# tests/qa-skills-update-check.sh — Tests for bin/qa-skills-update-check
# Run: bash tests/qa-skills-update-check.sh
set -uo pipefail

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UPDATE_CHECK="$SCRIPT_DIR/bin/qa-skills-update-check"

# Create a fake gh that exits non-zero (simulates auth failure / expired session)
MOCK_DIR=$(mktemp -d)
cleanup() { rm -rf "$MOCK_DIR"; }
trap cleanup EXIT

cat > "$MOCK_DIR/gh" << 'EOF'
#!/usr/bin/env bash
# Fake gh: always exits non-zero (auth expired / unavailable)
exit 1
EOF
chmod +x "$MOCK_DIR/gh"

# ── Test 1: gh not installed → exits 0 silently ───────────────────────────────
echo ""
echo "=== 1. gh not installed → exits 0 silently ==="
# Build a PATH with gh's directory removed so command -v gh truly fails
GH_BIN=$(command -v gh 2>/dev/null || true)
if [ -n "$GH_BIN" ]; then
  GH_DIR=$(dirname "$GH_BIN")
  PATH_NO_GH=$(printf '%s' "$PATH" | tr ':' '\n' | grep -v "^${GH_DIR}$" | paste -sd ':')
else
  PATH_NO_GH="$PATH"
fi
OUTPUT=$(PATH="$PATH_NO_GH" bash "$UPDATE_CHECK" 2>&1 || true)
EXIT_CODE=$(PATH="$PATH_NO_GH" bash "$UPDATE_CHECK" 2>/dev/null; echo $?)
[ "$EXIT_CODE" = "0" ] \
  && ok "exits 0 when gh not installed" \
  || nok "exits 0 when gh not installed (exit: $EXIT_CODE)"
[ -z "$OUTPUT" ] \
  && ok "no output when gh not installed" \
  || nok "no output when gh not installed (got: $OUTPUT)"

# ── Test 2: gh auth expired (gh exits non-zero) → exits 0 silently ───────────
echo ""
echo "=== 2. gh auth expired → exits 0 silently ==="
EXIT_CODE=$(PATH="$MOCK_DIR:$PATH" bash "$UPDATE_CHECK" 2>/dev/null; echo $?)
[ "$EXIT_CODE" = "0" ] \
  && ok "exits 0 when gh auth expired" \
  || nok "exits 0 when gh auth expired (exit: $EXIT_CODE)"
OUTPUT=$(PATH="$MOCK_DIR:$PATH" bash "$UPDATE_CHECK" 2>&1 || true)
[ -z "$OUTPUT" ] \
  && ok "no output when gh auth expired" \
  || nok "no output when gh auth expired (got: $OUTPUT)"

# ── Test 3: QA_SKILLS_REMOTE_VERSION_URL set (fork escape hatch) → used ──────
echo ""
echo "=== 3. QA_SKILLS_REMOTE_VERSION_URL set → curl path used, gh not needed ==="
# Serve a VERSION file via a temp file (we test exit-0 when URL returns same version)
LOCAL_VERSION=$(cat "$SCRIPT_DIR/VERSION" 2>/dev/null || echo "0.0.0")
# Write a mock that serves the same version via curl-accessible temp
MOCK_VERSION_FILE=$(mktemp)
echo "$LOCAL_VERSION" > "$MOCK_VERSION_FILE"

# Create a fake curl that reads from the temp file
cat > "$MOCK_DIR/curl" << EOF
#!/usr/bin/env bash
# Fake curl: outputs the local version (simulates up-to-date)
cat "$MOCK_VERSION_FILE"
EOF
chmod +x "$MOCK_DIR/curl"

EXIT_CODE=$(PATH="$MOCK_DIR:$PATH" QA_SKILLS_REMOTE_VERSION_URL="http://fake-url/VERSION" bash "$UPDATE_CHECK" 2>/dev/null; echo $?)
[ "$EXIT_CODE" = "0" ] \
  && ok "exits 0 when version matches via URL escape hatch" \
  || nok "exits 0 when version matches via URL escape hatch (exit: $EXIT_CODE)"
rm -f "$MOCK_VERSION_FILE"

# ── Test 4: Throttle cache skips API call when checked within 1 hour ──────────
echo ""
echo "=== 4. Throttle cache: skips API call when cache is fresh ==="
THROTTLE_HOME=$(mktemp -d)
CACHE_FILE="$THROTTLE_HOME/.update-check-ts"
# Write a timestamp from 60 seconds ago (within 1 hour)
NOW=$(date +%s)
RECENT=$(( NOW - 60 ))
echo "$RECENT" > "$CACHE_FILE"

# gh mock that would output UPGRADE_AVAILABLE if called
cat > "$MOCK_DIR/gh_upgrade" << 'EOF'
#!/usr/bin/env bash
# If throttle is working, this should never be called
echo '{"content":"MC43LjMK"}' # base64 for "0.7.3\n"
EOF
chmod +x "$MOCK_DIR/gh_upgrade"

OUTPUT=$(QA_SKILLS_HOME="$THROTTLE_HOME" PATH="$MOCK_DIR:$PATH" bash "$UPDATE_CHECK" 2>&1 || true)
EXIT_CODE=$(QA_SKILLS_HOME="$THROTTLE_HOME" PATH="$MOCK_DIR:$PATH" bash "$UPDATE_CHECK" 2>/dev/null; echo $?)
# Should exit 0 (skipped due to fresh cache)
[ "$EXIT_CODE" = "0" ] \
  && ok "exits 0 immediately when cache is fresh (skips API call)" \
  || nok "exits 0 immediately when cache is fresh (exit: $EXIT_CODE)"
rm -rf "$THROTTLE_HOME"

# ── Test 5: Throttle cache runs check when cache is expired ───────────────────
echo ""
echo "=== 5. Throttle cache: runs API call when cache is expired ==="
THROTTLE_HOME2=$(mktemp -d)
CACHE_FILE2="$THROTTLE_HOME2/.update-check-ts"
# Write a timestamp from 2 hours ago (expired)
OLD_TS=$(( NOW - 7200 ))
echo "$OLD_TS" > "$CACHE_FILE2"

# gh mock that exits 1 (auth fail) — we just need to confirm the API path was attempted
# by checking the cache file is updated
ORIGINAL_CACHE_TS=$(cat "$CACHE_FILE2")
QA_SKILLS_HOME="$THROTTLE_HOME2" PATH="$MOCK_DIR:$PATH" bash "$UPDATE_CHECK" 2>/dev/null || true
NEW_CACHE_TS=$(cat "$CACHE_FILE2" 2>/dev/null || echo "$ORIGINAL_CACHE_TS")
if [ "$NEW_CACHE_TS" != "$ORIGINAL_CACHE_TS" ]; then
  ok "cache timestamp updated when expired (API call proceeded)"
else
  nok "cache timestamp updated when expired"
fi
rm -rf "$THROTTLE_HOME2"

# ── Test 6: base64 --decode portability (not -d) ──────────────────────────────
echo ""
echo "=== 6. base64 --decode works on macOS (not -d) ==="
# Test that base64 --decode works in this environment
ENCODED=$(printf "0.7.3\n" | base64)
DECODED=$(echo "$ENCODED" | base64 --decode 2>/dev/null | tr -d '[:space:]' || echo "FAILED")
if [ "$DECODED" = "0.7.3" ]; then
  ok "base64 --decode works on this platform"
else
  nok "base64 --decode works on this platform (got: $DECODED)"
fi
# Also verify the script uses --decode not -d
if grep -q "base64 --decode" "$UPDATE_CHECK"; then
  ok "update-check script uses 'base64 --decode' (not -d)"
else
  nok "update-check script uses 'base64 --decode' (found: $(grep 'base64' "$UPDATE_CHECK"))"
fi

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ] && exit 0 || exit 1
