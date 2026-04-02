#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SCRIPTS_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PHASE1="$SCRIPTS_DIR/phase1.sh"

pass=0
fail=0

assert_equals() {
  local desc="$1" expected="$2" actual="$3"
  if [[ "$actual" == "$expected" ]]; then
    echo "  PASS: $desc"
    pass=$((pass + 1))
  else
    echo "  FAIL: $desc"
    echo "    expected: $expected"
    echo "    actual:   $actual"
    fail=$((fail + 1))
  fi
}

assert_file_exists() {
  local desc="$1" file="$2"
  if [[ -f "$file" ]]; then
    echo "  PASS: $desc"
    pass=$((pass + 1))
  else
    echo "  FAIL: $desc — file not found: $file"
    fail=$((fail + 1))
  fi
}

assert_json_field() {
  local desc="$1" file="$2" jq_expr="$3" expected="$4"
  local actual
  actual=$(jq -r "$jq_expr" "$file" 2>/dev/null || echo "__MISSING__")
  assert_equals "$desc" "$expected" "$actual"
}

# --- Single mode: init.json + iteration.json written ---
echo "Test: single mode — init.json and iteration.json written"
TMPDIR_1=$(mktemp -d)
RUN_DIR="$TMPDIR_1/run"
mkdir -p "$RUN_DIR/context"

# Minimal report.md
cat > "$TMPDIR_1/report.md" <<'EOF'
# Fix Report

| TC ID | Spec File | Justification | Base URL |
|-------|-----------|---------------|----------|
| TC-101 | regression/login.spec.js | element ('//div[@text="Login"]') not found | https://example.com |
EOF

SPEC_REPO="$TMPDIR_1" \
TEST_NO_GIT=true \
  bash "$PHASE1" "$TMPDIR_1/report.md" "$RUN_DIR"

assert_file_exists "init.json written" "$RUN_DIR/context/init.json"
assert_file_exists "iteration.json written" "$RUN_DIR/context/iteration.json"
assert_json_field "tcId set" "$RUN_DIR/context/init.json" '.tcId' "TC-101"
assert_json_field "specFile set" "$RUN_DIR/context/init.json" '.specFile' "regression/login.spec.js"
assert_json_field "errorMsg set" "$RUN_DIR/context/init.json" '.errorMsg' "element ('//div[@text=\"Login\"]') not found"
assert_json_field "baseUrl set" "$RUN_DIR/context/init.json" '.baseUrl' "https://example.com"
assert_json_field "iteration.current=0" "$RUN_DIR/context/iteration.json" '.current' "0"
assert_json_field "iteration.max=3" "$RUN_DIR/context/iteration.json" '.max' "3"
assert_json_field "iteration.history=[]" "$RUN_DIR/context/iteration.json" '.history | length' "0"

# --- SAFE_TC sanitization ---
echo "Test: SAFE_TC sanitization (spaces, slashes, unicode)"
TMPDIR_2=$(mktemp -d)
RUN_DIR2="$TMPDIR_2/run"
mkdir -p "$RUN_DIR2/context"

cat > "$TMPDIR_2/report.md" <<'EOF'
# Fix Report

| TC ID | Spec File | Justification | Base URL |
|-------|-----------|---------------|----------|
| TC-ID with spaces/slashes | regression/test.spec.js | error msg | https://example.com |
EOF

SPEC_REPO="$TMPDIR_2" \
TEST_NO_GIT=true \
  bash "$PHASE1" "$TMPDIR_2/report.md" "$RUN_DIR2"

safe_tc=$(jq -r '.safeTc' "$RUN_DIR2/context/init.json")
# Should contain only alphanumeric, dash, dot, underscore
if echo "$safe_tc" | grep -qE '^[a-zA-Z0-9._-]+$'; then
  echo "  PASS: SAFE_TC contains only valid branch chars"
  pass=$((pass + 1))
else
  echo "  FAIL: SAFE_TC has invalid chars: $safe_tc"
  fail=$((fail + 1))
fi

# --- Batch mode: TC_ID env vars ---
echo "Test: batch mode — reads from env vars"
TMPDIR_3=$(mktemp -d)
RUN_DIR3="$TMPDIR_3/run"
mkdir -p "$RUN_DIR3/context"

PROGRESS_FILE3="$TMPDIR_3/progress.json"
echo '{"failures":[{"tc_id":"TC-202","status":"pending"}]}' > "$PROGRESS_FILE3"

TC_ID="TC-202" \
SPEC_FILE="regression/dashboard.spec.js" \
ERROR_MSG="Expected 'Revenue' but got 'Revenue (2023)'" \
BASE_URL="https://example.com" \
SPEC_REPO="$TMPDIR_3" \
PROGRESS_JSON="$PROGRESS_FILE3" \
TEST_NO_GIT=true \
  bash "$PHASE1" "" "$RUN_DIR3"

assert_file_exists "init.json in batch mode" "$RUN_DIR3/context/init.json"
assert_json_field "batch tcId" "$RUN_DIR3/context/init.json" '.tcId' "TC-202"
assert_json_field "batch specFile" "$RUN_DIR3/context/init.json" '.specFile' "regression/dashboard.spec.js"

# progress.json updated with status:in_progress
assert_json_field "progress updated in_progress" "$PROGRESS_FILE3" \
  '.failures[] | select(.tc_id=="TC-202") | .status' "in_progress"

# --- iteration.json reset fresh on clean start (not --resume) ---
echo "Test: iteration.json always reset fresh without --resume"
TMPDIR_4=$(mktemp -d)
RUN_DIR4="$TMPDIR_4/run"
mkdir -p "$RUN_DIR4/context"

# Pre-existing iteration.json with old data
echo '{"current":2,"max":3,"history":[{"plan":"old"}]}' > "$RUN_DIR4/context/iteration.json"

cat > "$TMPDIR_4/report.md" <<'EOF'
# Fix Report

| TC ID | Spec File | Justification | Base URL |
|-------|-----------|---------------|----------|
| TC-303 | regression/test.spec.js | error | https://example.com |
EOF

SPEC_REPO="$TMPDIR_4" \
TEST_NO_GIT=true \
  bash "$PHASE1" "$TMPDIR_4/report.md" "$RUN_DIR4"

assert_json_field "iteration reset to 0" "$RUN_DIR4/context/iteration.json" '.current' "0"
assert_json_field "history cleared" "$RUN_DIR4/context/iteration.json" '.history | length' "0"

# --- Summary ---
echo ""
echo "Results: $pass passed, $fail failed"
[[ $fail -eq 0 ]] || exit 1
