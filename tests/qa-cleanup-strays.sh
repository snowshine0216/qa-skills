#!/usr/bin/env bash
# tests/qa-cleanup-strays.sh — tests for bin/qa-cleanup-strays
# Run: bash tests/qa-cleanup-strays.sh
set -uo pipefail

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="$REPO_ROOT/bin/qa-cleanup-strays"

TEST_TMPDIR=$(mktemp -d)
trap 'rm -rf "$TEST_TMPDIR"' EXIT

make_png() { printf '\x89PNG\r\n\x1a\n' > "$1"; }

# ── Test 1: removes allow-listed PNG files ────────────────────────────────────
echo ""
echo "=== 1. removes allow-listed PNG files ==="
T1="$TEST_TMPDIR/t1"; mkdir -p "$T1"
make_png "$T1/001-login.png"
make_png "$T1/s25-001-leafnode.png"
make_png "$T1/scenario15-002-report.png"
make_png "$T1/scenario-44-001-state.png"
bash "$SCRIPT" --dir "$T1" > /dev/null 2>&1
[[ ! -f "$T1/001-login.png" ]] && ok "001-login.png removed" || nok "001-login.png not removed"
[[ ! -f "$T1/s25-001-leafnode.png" ]] && ok "s25-*.png removed" || nok "s25-*.png not removed"
[[ ! -f "$T1/scenario15-002-report.png" ]] && ok "scenario15-*.png removed" || nok "scenario15-*.png not removed"
[[ ! -f "$T1/scenario-44-001-state.png" ]] && ok "scenario-44-*.png removed" || nok "scenario-44-*.png not removed"

# ── Test 2: removes allow-listed directories ─────────────────────────────────
echo ""
echo "=== 2. removes allow-listed screenshot directories ==="
T2="$TEST_TMPDIR/t2"; mkdir -p "$T2"
mkdir -p "$T2/.shots-s102"
mkdir -p "$T2/.tmp-screenshots-23"
mkdir -p "$T2/.tmp-screenshots"
mkdir -p "$T2/.screenshots"
bash "$SCRIPT" --dir "$T2" > /dev/null 2>&1
[[ ! -d "$T2/.shots-s102" ]] && ok ".shots-* removed" || nok ".shots-* not removed"
[[ ! -d "$T2/.tmp-screenshots-23" ]] && ok ".tmp-screenshots-23 removed" || nok ".tmp-screenshots-23 not removed"
[[ ! -d "$T2/.tmp-screenshots" ]] && ok ".tmp-screenshots removed" || nok ".tmp-screenshots not removed"
[[ ! -d "$T2/.screenshots" ]] && ok ".screenshots removed" || nok ".screenshots not removed"

# ── Test 3: does NOT remove non-allow-listed files ────────────────────────────
echo ""
echo "=== 3. ignores non-allow-listed files ==="
T3="$TEST_TMPDIR/t3"; mkdir -p "$T3"
echo "readme" > "$T3/README.md"
make_png "$T3/random-image.png"
mkdir -p "$T3/src"
bash "$SCRIPT" --dir "$T3" > /dev/null 2>&1
[[ -f "$T3/README.md" ]] && ok "README.md preserved" || nok "README.md removed (should not be)"
[[ -f "$T3/random-image.png" ]] && ok "random-image.png preserved" || nok "random-image.png removed (should not be)"
[[ -d "$T3/src" ]] && ok "src/ preserved" || nok "src/ removed (should not be)"

# ── Test 4: --dry-run does not remove anything ────────────────────────────────
echo ""
echo "=== 4. --dry-run previews without deleting ==="
T4="$TEST_TMPDIR/t4"; mkdir -p "$T4"
make_png "$T4/001-dry.png"
mkdir -p "$T4/.shots-dry"
bash "$SCRIPT" --dir "$T4" --dry-run > /dev/null 2>&1
[[ -f "$T4/001-dry.png" ]] && ok "--dry-run: file preserved" || nok "--dry-run: file deleted (should not be)"
[[ -d "$T4/.shots-dry" ]] && ok "--dry-run: dir preserved" || nok "--dry-run: dir deleted (should not be)"

# ── Summary ───────────────────────────────────────────────────────────────────
echo ""
echo "Results: $PASS passed, $FAIL failed"
[[ $FAIL -eq 0 ]] && exit 0 || exit 1
