#!/usr/bin/env bash
# tests/qa-skills-banner.sh — Tests for the update banner in bin/qa-skills
# Run: bash tests/qa-skills-banner.sh
set -uo pipefail

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
QA_SKILLS="$SCRIPT_DIR/bin/qa-skills"

# Create a mock update-check that emits UPGRADE_AVAILABLE
MOCK_DIR=$(mktemp -d)
cleanup() { rm -rf "$MOCK_DIR"; }
trap cleanup EXIT

MOCK_UPDATE_CHECK="$MOCK_DIR/qa-skills-update-check"

make_upgrade_mock() {
  cat > "$MOCK_UPDATE_CHECK" << 'EOF'
#!/usr/bin/env bash
echo "UPGRADE_AVAILABLE 0.7.2 0.7.3 5"
exit 1
EOF
  chmod +x "$MOCK_UPDATE_CHECK"
}

make_uptodate_mock() {
  cat > "$MOCK_UPDATE_CHECK" << 'EOF'
#!/usr/bin/env bash
exit 0
EOF
  chmod +x "$MOCK_UPDATE_CHECK"
}

# We test the banner by invoking qa-skills version (fast command) and checking stdout
# We override bin/qa-skills-update-check via PATH or symlink trick:
# qa-skills calls "$SCRIPT_DIR/bin/qa-skills-update-check" directly, so we
# temporarily symlink our mock into a temp bin dir and patch SCRIPT_DIR via env
# Instead: create a temp bin/ dir, put mock there, set SCRIPT_DIR via workaround.
# Easiest: source qa-skills with _QA_SKILLS_TEST_SOURCE=1, then call _run_banner manually.
# But banner is inline in dispatch — so we must invoke the full script.
# Strategy: create a wrapper that substitutes the update-check binary in-place.

setup_mock_bin() {
  local mode="$1"
  cp -r "$SCRIPT_DIR/bin" "$MOCK_DIR/bin"
  if [ "$mode" = "upgrade" ]; then
    make_upgrade_mock
    cp "$MOCK_UPDATE_CHECK" "$MOCK_DIR/bin/qa-skills-update-check"
  else
    make_uptodate_mock
    cp "$MOCK_UPDATE_CHECK" "$MOCK_DIR/bin/qa-skills-update-check"
  fi
  # Point SCRIPT_DIR at mock by creating a minimal qa-skills structure
  mkdir -p "$MOCK_DIR/skills"
  cp "$SCRIPT_DIR/VERSION" "$MOCK_DIR/VERSION" 2>/dev/null || echo "0.7.2" > "$MOCK_DIR/VERSION"
  # Patch qa-skills to use MOCK_DIR as SCRIPT_DIR
  sed "s|SCRIPT_DIR=\"\$(cd.*pwd)\"|SCRIPT_DIR=\"$MOCK_DIR\"|" \
    "$SCRIPT_DIR/bin/qa-skills" > "$MOCK_DIR/bin/qa-skills"
  chmod +x "$MOCK_DIR/bin/qa-skills"
}

# ── Test 1: Banner shown when UPGRADE_AVAILABLE ───────────────────────────────
echo ""
echo "=== 1. Banner shown when UPGRADE_AVAILABLE ==="
setup_mock_bin "upgrade"
OUTPUT=$(CI="" QA_SKILLS_QUIET="" bash "$MOCK_DIR/bin/qa-skills" version 2>&1 || true)
if echo "$OUTPUT" | grep -q "update available"; then
  ok "banner appears when upgrade available"
else
  nok "banner appears when upgrade available (got: $OUTPUT)"
fi
if echo "$OUTPUT" | grep -q "0.7.2.*0.7.3\|0.7.3"; then
  ok "banner shows version numbers"
else
  nok "banner shows version numbers (got: $OUTPUT)"
fi

# ── Test 2: Banner suppressed when CI=true ────────────────────────────────────
echo ""
echo "=== 2. Banner suppressed when CI=true ==="
setup_mock_bin "upgrade"
OUTPUT=$(CI=true QA_SKILLS_QUIET="" bash "$MOCK_DIR/bin/qa-skills" version 2>&1 || true)
if ! echo "$OUTPUT" | grep -q "update available"; then
  ok "banner suppressed when CI=true"
else
  nok "banner suppressed when CI=true (got: $OUTPUT)"
fi

# ── Test 3: Banner suppressed when QA_SKILLS_QUIET=1 ─────────────────────────
echo ""
echo "=== 3. Banner suppressed when QA_SKILLS_QUIET=1 ==="
setup_mock_bin "upgrade"
OUTPUT=$(CI="" QA_SKILLS_QUIET=1 bash "$MOCK_DIR/bin/qa-skills" version 2>&1 || true)
if ! echo "$OUTPUT" | grep -q "update available"; then
  ok "banner suppressed when QA_SKILLS_QUIET=1"
else
  nok "banner suppressed when QA_SKILLS_QUIET=1 (got: $OUTPUT)"
fi

# ── Test 4: No banner when up to date ────────────────────────────────────────
echo ""
echo "=== 4. No banner when up to date ==="
setup_mock_bin "uptodate"
OUTPUT=$(CI="" QA_SKILLS_QUIET="" bash "$MOCK_DIR/bin/qa-skills" version 2>&1 || true)
if ! echo "$OUTPUT" | grep -q "update available"; then
  ok "no banner when up to date"
else
  nok "no banner when up to date (got: $OUTPUT)"
fi

# ── Test 5: Update-check failure is silent (|| true) ─────────────────────────
echo ""
echo "=== 5. update-check crash → silent (banner block does not abort script) ==="
cat > "$MOCK_DIR/bin/qa-skills-update-check" << 'EOF'
#!/usr/bin/env bash
exit 2  # non-zero, non-1 (simulates crash)
EOF
chmod +x "$MOCK_DIR/bin/qa-skills-update-check"
sed "s|SCRIPT_DIR=\"\$(cd.*pwd)\"|SCRIPT_DIR=\"$MOCK_DIR\"|" \
  "$SCRIPT_DIR/bin/qa-skills" > "$MOCK_DIR/bin/qa-skills"
chmod +x "$MOCK_DIR/bin/qa-skills"
CI="" QA_SKILLS_QUIET="" bash "$MOCK_DIR/bin/qa-skills" version > /dev/null 2>&1
EXIT_CODE=$?
if [ "$EXIT_CODE" = "0" ]; then
  ok "script exits 0 even when update-check crashes"
else
  nok "script exits 0 even when update-check crashes (exit: $EXIT_CODE)"
fi

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ] && exit 0 || exit 1
