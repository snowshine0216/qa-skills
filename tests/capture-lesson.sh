#!/usr/bin/env bash
# tests/capture-lesson.sh — Unit tests for skills/qa-browser-test/scripts/capture-lesson.sh
# Run: bash tests/capture-lesson.sh
set -uo pipefail

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CAPTURE_LESSON="$SCRIPT_DIR/skills/qa-browser-test/scripts/capture-lesson.sh"
# The script always writes to REPO_ROOT/output/qa-browser-test/<run-id>/
# REPO_ROOT is resolved from the script's own location.
REPO_ROOT="$SCRIPT_DIR"

BODY=$(mktemp)
printf "## Lesson\n\nSomething we learned.\n" > "$BODY"

# Unique run-id prefix to avoid collisions with real data
TS="$(date +%s)"
TEST_RUN="TEST-CAPTURE-${TS}"

# Cleanup helper
cleanup() {
  rm -f "$BODY"
  rm -rf "$REPO_ROOT/output/qa-browser-test/$TEST_RUN"
  rm -rf "$REPO_ROOT/output/qa-browser-test/BCIN-VALID-${TS}"
}
trap cleanup EXIT

echo ""
echo "=== capture-lesson.sh ==="

echo ""
echo "1. Missing args → exit 1"
out=$(bash "$CAPTURE_LESSON" 2>&1); rc=$?
[ $rc -eq 1 ]                   && ok "exit 1 on no args"    || nok "exit 1 on no args (got $rc)"
echo "$out" | grep -q "Usage"   && ok "Usage in output"      || nok "Usage in output"

echo ""
echo "2. Invalid RUN_ID (path traversal) → exit 1"
out=$(bash "$CAPTURE_LESSON" "../../etc" "$BODY" 2>&1); rc=$?
[ $rc -eq 1 ]                      && ok "exit 1 on traversal" || nok "exit 1 on traversal (got $rc)"
echo "$out" | grep -q "alphanumeric" && ok "error msg"        || nok "error msg"

echo ""
echo "3. BODY_PATH not found → exit 1"
out=$(bash "$CAPTURE_LESSON" "$TEST_RUN" "/tmp/no-such-file-${TS}.md" 2>&1); rc=$?
[ $rc -eq 1 ]                     && ok "exit 1 on missing body" || nok "exit 1 on missing body (got $rc)"
echo "$out" | grep -q "not found" && ok "not found msg"          || nok "not found msg"

echo ""
echo "4. New file → created with header + lesson, exit 0"
out=$(bash "$CAPTURE_LESSON" "$TEST_RUN" "$BODY" 2>&1); rc=$?
[ $rc -eq 0 ]                     && ok "exit 0 on success"         || nok "exit 0 on success (got $rc): $out"
# Script prints the lessons file path to stdout
LESSONS_FILE=$(echo "$out" | tail -1)
[ -f "$LESSONS_FILE" ]            && ok "lessons_learned.md created" || nok "lessons_learned.md created (path: $LESSONS_FILE)"
grep -q "# Lessons Learned" "$LESSONS_FILE" 2>/dev/null && ok "header present" || nok "header present"
grep -q "## Lesson captured at"   "$LESSONS_FILE" 2>/dev/null && ok "dated section" || nok "dated section"
grep -q "Something we learned"    "$LESSONS_FILE" 2>/dev/null && ok "body content"  || nok "body content"

echo ""
echo "5. Append to existing file → header once, two lesson sections"
out=$(bash "$CAPTURE_LESSON" "$TEST_RUN" "$BODY" 2>&1); rc=$?
[ $rc -eq 0 ]                     && ok "exit 0 on append"       || nok "exit 0 on append (got $rc)"
COUNT=$(grep -c "## Lesson captured at" "$LESSONS_FILE" 2>/dev/null || echo 0)
[ "$COUNT" -eq 2 ]                && ok "two lesson sections"    || nok "two lesson sections (got $COUNT)"
HEADER_COUNT=$(grep -c "# Lessons Learned" "$LESSONS_FILE" 2>/dev/null || echo 0)
[ "$HEADER_COUNT" -eq 1 ]         && ok "header appears once"   || nok "header appears once (got $HEADER_COUNT)"

echo ""
echo "6. RUN_ID with hyphens and digits is accepted"
out=$(bash "$CAPTURE_LESSON" "BCIN-VALID-${TS}" "$BODY" 2>&1); rc=$?
[ $rc -eq 0 ]                     && ok "hyphenated RUN_ID OK"   || nok "hyphenated RUN_ID OK (got $rc)"

echo ""
echo "─────────────────────────────"
echo "PASS: $PASS  FAIL: $FAIL"
[ "$FAIL" -eq 0 ] && exit 0 || exit 1
