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
# Create a fake gh that exits 127 (simulates command not found at the OS level)
cat > "$MOCK_DIR/gh-missing" << 'EOF'
#!/usr/bin/env bash
exit 127
EOF
chmod +x "$MOCK_DIR/gh-missing"
# Rename to gh temporarily (use a separate mock dir so test 2 is unaffected)
MOCK_DIR_NO_GH=$(mktemp -d)
cat > "$MOCK_DIR_NO_GH/gh" << 'EOF'
#!/usr/bin/env bash
exit 127
EOF
chmod +x "$MOCK_DIR_NO_GH/gh"
OUTPUT=$(PATH="$MOCK_DIR_NO_GH:$PATH" bash "$UPDATE_CHECK" 2>&1 || true)
EXIT_CODE=$(PATH="$MOCK_DIR_NO_GH:$PATH" bash "$UPDATE_CHECK" 2>/dev/null; echo $?)
[ "$EXIT_CODE" = "0" ] \
  && ok "exits 0 when gh not installed" \
  || nok "exits 0 when gh not installed (exit: $EXIT_CODE)"
[ -z "$OUTPUT" ] \
  && ok "no output when gh not installed" \
  || nok "no output when gh not installed (got: $OUTPUT)"
rm -rf "$MOCK_DIR_NO_GH"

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

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ] && exit 0 || exit 1
