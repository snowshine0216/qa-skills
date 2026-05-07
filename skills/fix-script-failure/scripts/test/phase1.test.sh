#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SCRIPTS_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PHASE1="$SCRIPTS_DIR/phase1.sh"

pass=0
fail=0

_CLEANUP_DIRS=()
_cleanup() { rm -rf "${_CLEANUP_DIRS[@]}" 2>/dev/null || true; }
trap _cleanup EXIT INT TERM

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
TMPDIR_1=$(mktemp -d); _CLEANUP_DIRS+=("$TMPDIR_1")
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
TMPDIR_2=$(mktemp -d); _CLEANUP_DIRS+=("$TMPDIR_2")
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
TMPDIR_3=$(mktemp -d); _CLEANUP_DIRS+=("$TMPDIR_3")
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
TMPDIR_4=$(mktemp -d); _CLEANUP_DIRS+=("$TMPDIR_4")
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

# --- SPEC_REPO from ~/.qa-skills-config.json when env var unset ---
echo "Test: SPEC_REPO falls back to ~/.qa-skills-config.json specRepo"
TMPDIR_5=$(mktemp -d); _CLEANUP_DIRS+=("$TMPDIR_5")
RUN_DIR5="$TMPDIR_5/run"
mkdir -p "$RUN_DIR5/context"
mkdir -p "$TMPDIR_5/home" "$TMPDIR_5/spec-repo-from-config"

cat > "$TMPDIR_5/home/.qa-skills-config.json" <<EOF
{"specRepo": "$TMPDIR_5/spec-repo-from-config", "wdioRoot": "$TMPDIR_5/wdio-from-config"}
EOF

cat > "$TMPDIR_5/report.md" <<'EOF'
# Fix Report

| TC ID | Spec File | Justification | Base URL |
|-------|-----------|---------------|----------|
| TC-401 | regression/x.spec.js | err | https://example.com |
EOF

env -u SPEC_REPO HOME="$TMPDIR_5/home" \
  TEST_NO_GIT=true \
  bash "$PHASE1" "$TMPDIR_5/report.md" "$RUN_DIR5"

assert_json_field "specRepo from config" "$RUN_DIR5/context/init.json" '.specRepo' \
  "$TMPDIR_5/spec-repo-from-config"

# --- SPEC_REPO falls back to wdioRoot when specRepo absent in config ---
echo "Test: SPEC_REPO falls back to wdioRoot when specRepo absent"
TMPDIR_5b=$(mktemp -d); _CLEANUP_DIRS+=("$TMPDIR_5b")
RUN_DIR5b="$TMPDIR_5b/run"
mkdir -p "$RUN_DIR5b/context" "$TMPDIR_5b/home" "$TMPDIR_5b/wdio-only"

cat > "$TMPDIR_5b/home/.qa-skills-config.json" <<EOF
{"wdioRoot": "$TMPDIR_5b/wdio-only"}
EOF

cat > "$TMPDIR_5b/report.md" <<'EOF'
# Fix Report

| TC ID | Spec File | Justification | Base URL |
|-------|-----------|---------------|----------|
| TC-401b | regression/x.spec.js | err | https://example.com |
EOF

env -u SPEC_REPO HOME="$TMPDIR_5b/home" \
  TEST_NO_GIT=true \
  bash "$PHASE1" "$TMPDIR_5b/report.md" "$RUN_DIR5b"

assert_json_field "specRepo falls back to wdioRoot" "$RUN_DIR5b/context/init.json" '.specRepo' \
  "$TMPDIR_5b/wdio-only"

# --- SPEC_REPO env var wins over config ---
echo "Test: SPEC_REPO env wins over ~/.qa-skills-config.json"
TMPDIR_6=$(mktemp -d); _CLEANUP_DIRS+=("$TMPDIR_6")
RUN_DIR6="$TMPDIR_6/run"
mkdir -p "$RUN_DIR6/context"
mkdir -p "$TMPDIR_6/home" "$TMPDIR_6/from-config" "$TMPDIR_6/from-env"

cat > "$TMPDIR_6/home/.qa-skills-config.json" <<EOF
{"specRepo": "$TMPDIR_6/from-config"}
EOF

cat > "$TMPDIR_6/report.md" <<'EOF'
# Fix Report

| TC ID | Spec File | Justification | Base URL |
|-------|-----------|---------------|----------|
| TC-501 | regression/x.spec.js | err | https://example.com |
EOF

HOME="$TMPDIR_6/home" \
SPEC_REPO="$TMPDIR_6/from-env" \
TEST_NO_GIT=true \
  bash "$PHASE1" "$TMPDIR_6/report.md" "$RUN_DIR6"

assert_json_field "env wins over config" "$RUN_DIR6/context/init.json" '.specRepo' \
  "$TMPDIR_6/from-env"

# --- baseBranch from config captured in init.json ---
echo "Test: baseBranch from ~/.qa-skills-config.json captured in init.json"
TMPDIR_7=$(mktemp -d); _CLEANUP_DIRS+=("$TMPDIR_7")
RUN_DIR7="$TMPDIR_7/run"
mkdir -p "$RUN_DIR7/context" "$TMPDIR_7/home"

cat > "$TMPDIR_7/home/.qa-skills-config.json" <<EOF
{"specRepo": "$TMPDIR_7", "baseBranch": "develop"}
EOF

cat > "$TMPDIR_7/report.md" <<'EOF'
# Fix Report

| TC ID | Spec File | Justification | Base URL |
|-------|-----------|---------------|----------|
| TC-601 | regression/x.spec.js | err | https://example.com |
EOF

env -u SPEC_REPO -u BASE_BRANCH HOME="$TMPDIR_7/home" \
  TEST_NO_GIT=true \
  bash "$PHASE1" "$TMPDIR_7/report.md" "$RUN_DIR7"

assert_json_field "baseBranch from config" "$RUN_DIR7/context/init.json" '.baseBranch' "develop"

# --- BASE_BRANCH env var wins over config ---
echo "Test: BASE_BRANCH env wins over config"
TMPDIR_8=$(mktemp -d); _CLEANUP_DIRS+=("$TMPDIR_8")
RUN_DIR8="$TMPDIR_8/run"
mkdir -p "$RUN_DIR8/context" "$TMPDIR_8/home"

cat > "$TMPDIR_8/home/.qa-skills-config.json" <<EOF
{"specRepo": "$TMPDIR_8", "baseBranch": "develop"}
EOF

cat > "$TMPDIR_8/report.md" <<'EOF'
# Fix Report

| TC ID | Spec File | Justification | Base URL |
|-------|-----------|---------------|----------|
| TC-701 | regression/x.spec.js | err | https://example.com |
EOF

HOME="$TMPDIR_8/home" \
BASE_BRANCH="hotfix" \
TEST_NO_GIT=true \
  bash "$PHASE1" "$TMPDIR_8/report.md" "$RUN_DIR8"

assert_json_field "BASE_BRANCH env wins" "$RUN_DIR8/context/init.json" '.baseBranch' "hotfix"

# --- baseBranch defaults to m2021 when neither env nor config set ---
echo "Test: baseBranch defaults to m2021"
TMPDIR_9=$(mktemp -d); _CLEANUP_DIRS+=("$TMPDIR_9")
RUN_DIR9="$TMPDIR_9/run"
mkdir -p "$RUN_DIR9/context" "$TMPDIR_9/home"

# No config file at all
cat > "$TMPDIR_9/report.md" <<'EOF'
# Fix Report

| TC ID | Spec File | Justification | Base URL |
|-------|-----------|---------------|----------|
| TC-801 | regression/x.spec.js | err | https://example.com |
EOF

env -u BASE_BRANCH HOME="$TMPDIR_9/home" \
  SPEC_REPO="$TMPDIR_9" \
  TEST_NO_GIT=true \
  bash "$PHASE1" "$TMPDIR_9/report.md" "$RUN_DIR9"

assert_json_field "baseBranch defaults to m2021" "$RUN_DIR9/context/init.json" '.baseBranch' "m2021"

# --- Summary ---
echo ""
echo "Results: $pass passed, $fail failed"
[[ $fail -eq 0 ]] || exit 1
